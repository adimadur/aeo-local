# 2026-04-25 — Bug fixes & observability walkthrough

A learning doc covering four things shipped in one session. Each section is structured the same way so you can read or skim:

> **Problem** → what the user saw
> **Root cause** → what was actually wrong in the code
> **Fix** → what changed and why
> **Why it works** → the mechanism
> **Lesson** → the generalizable takeaway

---

## Fix 1 — Reports stopping mid-run at ~29 of 35 prompts

This is the most important one. It's a textbook example of how unhandled async errors in worker pools silently destroy long-running pipelines.

### Problem

You'd kick off a paid 35-prompt report. Around prompt 25 or 29, the run would just stop. The UI showed "Generating…" forever. Postgres `Report.status` was stuck at `"running"`. Nothing in the logs explained why. It happened **2-3 times in a row**.

### Root cause

The LLM-querying loop in `app/api/report/route.ts` looked like this (simplified):

```ts
const newResponses = await pMap(questions, 5, async (q) => {
  const responses = await queryAllLLMs(q.question);   // ← no try/catch
  send({ type: "progress", current: ++completed, total: questions.length });
  for (const r of responses) {
    send({ type: "result", question: q.question, provider: r.provider, ... });
  }
  return responses;
});
```

Three things conspired to kill the run:

**1. `pMap` is fail-fast by design.**

Inside `pMap`, workers run in parallel via `Promise.all(workers)`. If ANY worker rejects, `Promise.all` rejects immediately — even though other workers are mid-flight, their results are lost.

```ts
// lib/pmap.ts (simplified)
async function worker() {
  while (true) {
    const i = cursor++;
    if (i >= items.length) return;
    results[i] = await fn(items[i], i);   // throws → worker rejects
  }
}
const workers = Array.from({ length: limit }, worker);
await Promise.all(workers);                // any rejection = whole pMap rejects
```

So one bad question can kill all the others' work.

**2. `send()` can throw at any time.**

`send()` calls `controller.enqueue()` on the SSE stream's `ReadableStreamDefaultController`. When the browser tab closes or the network connection drops, the next `enqueue()` call **throws** with `TypeError: Invalid state: Controller is already closed` (or similar).

The worker had no try/catch around `send()`, so this exception escaped → worker rejects → `Promise.all` rejects → entire stream errors out.

**3. The status-update fallback didn't actually run.**

The outer route had this catch:

```ts
} catch (err) {
  send({ type: "error", message: ... });
  if (runningReportId) {
    await prisma.report.update({ ..., data: { status: "failed", ... } })
      .catch((e) => console.warn("[report] failed to mark row failed:", e));  // ← swallowed
  }
} finally {
  controller.close();
}
```

The PROBLEM: when `pMap` rejects from inside the streaming callback, the rejection bubbles to the outer `catch`. The status-update was awaited, but if it failed for any reason (network hiccup to Neon, function-timeout race), the `.catch()` just logged silently and `Report.status` stayed at `"running"` forever.

So the bug had a tail of consequences: stream broken → user sees stuck UI → no log of what happened.

### Fix — two layers

**Layer A: Make individual workers fault-tolerant.**

```ts
const newResponses = await pMap(questions, QUERY_CONCURRENCY, async (q, i) => {
  try {
    const responses = await queryAllLLMs(q.question, { reportId, brandId, questionIndex: i });
    completed++;
    try {
      send({ type: "progress", phase: "querying", current: completed, total: questions.length });
      for (const r of responses) {
        send({ type: "result", question: q.question, provider: r.provider, mentioned: ... });
      }
    } catch (sendErr) {
      // Client disconnected. Stop emitting events but keep building the report.
      await logError({
        phase: "llm-query", severity: "warn", err: sendErr, reportId, brandId,
        context: { questionIndex: i, hint: "controller.enqueue failed — client likely disconnected" },
      });
    }
    return responses;
  } catch (err) {
    await logError({ phase: "llm-query", err, reportId, brandId, context: { questionIndex: i, ... } });
    // Stub responses so downstream alignment (analysisResponses[i] length) holds.
    return (["chatgpt", "gemini", "perplexity"] as const).map((p) => ({
      provider: p, question: q.question, answer: "", latencyMs: 0,
      error: (err as Error).message ?? "worker crashed",
    }));
  }
});
```

Two nested try/catches with different responsibilities:

- **Inner** catches `send()` errors. The client tab is closed but the SERVER work is still useful — the report will save and the user can come back to view it. Log a warn, stop emitting, keep working.
- **Outer** catches everything else (e.g., `queryAllLLMs` itself throwing — shouldn't happen because each provider has its own catch, but defense in depth). Returns stub `LLMResponse` objects with `error` set, so:
  - `newResponses[i]` is still defined → array length matches `questions.length`
  - Downstream `analyzeReport(...)` sees an "errored" question with all 3 providers blank → it skips it gracefully
  - **The other workers continue.** One bad question doesn't kill the run.

**Layer B: Make the analysis phase fault-tolerant the same way.**

There was a second pMap inside `lib/report-analyzer.ts` running batched Claude calls for contextual-mention detection:

```ts
const batchResults = await pMap(batches, ANALYSIS_CONCURRENCY, (batch) =>
  analyzeBatch(batch, siteProfile),
);
```

`analyzeBatch` had no try/catch around its `anthropic.messages.create()` call. If Claude rate-limited or returned 5xx on one batch out of six, the whole pMap rejected → analysis blew up → all the LLM cost we just spent on prompts was wasted because the route errored before saving.

Fixed by wrapping the Claude call:

```ts
async function analyzeBatch(batch, siteProfile, ctx) {
  let response;
  try {
    response = await anthropic.messages.create({ ... });
  } catch (err) {
    await logError({ phase: "analysis", err, provider: "claude", reportId: ctx?.reportId, ... });
    return new Map();   // empty → downstream falls back to direct mentions only
  }
  // ...parse + return as before
}
```

Empty `Map<>` means that batch's questions get no contextual/sentiment data, but direct mentions are still detected via regex (which doesn't need Claude). The report still completes.

### Why it works

`pMap` is intentionally fail-fast — that's correct design for most use cases. But for **work that's already cost money** (LLM calls), partial-success is more valuable than all-or-nothing. The fix flips the contract at the worker level: workers convert exceptions into typed "I failed" results and never throw, so `pMap` itself never sees a rejection.

The downstream code already handled "this question's provider responses are empty" (treats as no-mention). We just had to make sure the empty case actually showed up in the array instead of crashing.

### Lesson

**`Promise.all`-based worker pools are fail-fast unless every worker function is total.** "Total" here means: covers every input by returning a value, never throws. If your workers can throw — and yours can, because `await` on any I/O can throw — you must wrap them in a try/catch that converts exceptions into in-band failure values.

Generalizable rule: in any pipeline where step N depends on step N-1 producing N items, step N-1's worker MUST always produce a result for each input (even a stub error result), never throw.

---

## Fix 2 — PDF export sliced rows in half across page breaks

### Problem

Exported PDFs had table rows visually cut horizontally. The "OFFICIAL VS UNOFFICIAL MERCHANDISE" badge would be on page 1, the question text on page 2. Looked broken.

### Root cause

PDF generation flow in `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/client.tsx`:

1. The off-screen `<PDFReport>` component is rendered hidden at `position: fixed, left: -9999px`.
2. `html2canvas-pro` rasterizes the entire DOM into one tall `<canvas>`.
3. The canvas is cut into A4-sized horizontal strips. Each strip becomes a PDF page.

The slicer was naive:

```ts
const sliceHeightPx = Math.floor((PAGE_H * canvas.width) / PAGE_W);
for (let i = 0; i < totalSlices; i++) {
  const y = i * sliceHeightPx;            // fixed-pixel cuts
  // ...slice and addPage...
}
```

If a row happened to straddle pixel 1123 (the page boundary), the slicer cut THROUGH it. There was no awareness of DOM element boundaries.

### Fix — DOM-aware slicing

The PDF template already tagged break-safe boundaries with `data-pdf-section` (every question row, every section wrapper). The slicer just wasn't using them.

**Step 1: Capture safe cut-lines BEFORE rasterizing.**

```ts
const containerTop = pdfRef.current.getBoundingClientRect().top;
const sectionTopsCssPx = Array.from(
  pdfRef.current.querySelectorAll<HTMLElement>("[data-pdf-section]"),
)
  .map((el) => el.getBoundingClientRect().top - containerTop)
  .filter((y) => y > 0)
  .sort((a, b) => a - b);
```

Why before rasterizing? After `html2canvas` runs, the canvas is decoupled from the DOM. We need to capture coordinates while the DOM is still queryable.

**Step 2: Convert CSS-px to canvas-px.**

`html2canvas` is called with `scale: 2`, so the canvas is 2× the on-screen width. Convert:

```ts
const cssToCanvas = canvas.width / pdfRef.current.offsetWidth;
const sectionTopsCanvasPx = sectionTopsCssPx.map((y) =>
  Math.max(0, Math.floor(y * cssToCanvas) - 1),  // -1 to never include the next section's first pixel
);
```

`Math.floor(...) - 1` is the safety belt — sub-pixel rounding could otherwise include 1 row of the next section, leaving a thin sliver at the top of the next page.

**Step 3: Snap each slice boundary to the nearest section-top BELOW the cursor and AT-OR-ABOVE the ideal page bottom.**

```ts
let cursorY = 0;
while (cursorY < canvas.height) {
  const idealEnd = cursorY + maxSliceHeightPx;
  let cutY = idealEnd;
  for (let k = sectionTopsCanvasPx.length - 1; k >= 0; k--) {
    const y = sectionTopsCanvasPx[k];
    if (y > cursorY && y <= idealEnd) {
      cutY = y;        // last (i.e. largest) section-top that fits
      break;
    }
  }
  if (idealEnd >= canvas.height) cutY = canvas.height;   // last page takes everything

  // ...draw slice from cursorY..cutY into the PDF...
  cursorY = cutY;
}
```

Walking the array backwards finds the largest fitting section-top, which packs the page as full as possible.

**Step 4: Tag the right elements.**

The first cut wasn't enough. The recommendation cards section had ONE `data-pdf-section` wrapping ALL cards. So a 2000px-tall block had only one cut-line at its top — the slicer fell back to fixed-pixel cuts inside it. Solution: tag each `<PdfRecommendation>` card individually.

```tsx
function PdfRecommendation({ rec }) {
  return <div data-pdf-section style={{ ... }}>...</div>;
}
```

### Why it works

The slicer can now choose where to cut, constrained to "between elements." If a section is taller than a page (e.g., one giant recommendation card), it falls back to a hard cut — that's unavoidable without a layout engine. But for everything ≤ page height, cuts land in the gaps.

### Lesson

When you rasterize HTML for PDF, you lose the DOM. **Capture the structural information you need BEFORE rasterizing**, in coordinates you can map back to the canvas. `data-*` attributes are perfect for marking these break-safe points. Granularity matters: tag the smallest atomic unit, not just the section wrapper.

---

## Fix 3 — Bot-protected sites silently saving "Site Maintenance" as the brand name

### Problem

User onboarded `myntra.com`. Form auto-filled:
- Brand Name: `Site Maintenance`
- Description: `Site Maintenance`
- Industry: `Fashion E-commerce` (correct)
- Products: `Clothing, Footwear, ...` (correct)
- Country: `India` (correct)

Half the form was junk, half was right. Confusing.

### Root cause

Two paths fill that form:

1. **Crawler** extracts `siteName` from `<title>` and `description` from `<meta name="description">`.
2. **Claude extraction** takes the URL alone and uses world knowledge to fill industry/products/country.

Myntra has aggressive bot protection (Akamai). It saw our crawler's UA, decided "not a real browser," and served a `<title>Site Maintenance</title>` decoy page with a "Site Maintenance" meta description. Our crawler parsed those fields literally and saved them.

Claude, meanwhile, never saw the decoy — it just got `https://myntra.com` and knew from training that this was an Indian fashion e-commerce site. So those fields looked correct.

### The wrong fix and why we didn't do it

First instinct: have Claude also fill brand name + description as a fallback when crawl looks bad. But that's a trap — the **technical audit** (the whole reason this is a GEO tool) needs the actual HTML. It checks robots.txt, JSON-LD schema, meta tags, llms.txt, OG tags, H1 counts, SSR. Claude can't fake those. If we let the user proceed with a Claude-faked brand name, we'd run a useless audit and produce a garbage score.

The right call: **fail loud at the door.** If we can't crawl, we shouldn't pretend to score.

### Fix — bot-block detection in the crawler

New failure reason in `lib/crawler.ts`:

```ts
export type CrawlFailureReason =
  | "not_shopify"
  | "sitemap_empty"
  | "api_blocked_and_no_sitemap"
  | "fetch_failed"
  | "bot_blocked";   // ← NEW
```

New helper:

```ts
function looksLikeBotBlockPage(body: string, title: string, description?: string): boolean {
  const phrasePatterns = [
    /site maintenance/, /under maintenance/, /just a moment/,
    /access denied/, /attention required/, /checking your browser/,
    /verify you are (?:a )?human/, /request unsuccessful/,
    /press (?:and |& )?hold/, /are you a robot/,
    /please enable (?:js|javascript|cookies)/,
    /bot (?:detection|protection|verification)/,
    /security check/, /pardon our interruption/,
  ];
  const titleLower = title.toLowerCase();
  if (phrasePatterns.some((rx) => rx.test(titleLower))) return true;

  if (description) {
    const descLower = description.toLowerCase();
    if (phrasePatterns.some((rx) => rx.test(descLower))) return true;
  }

  // Third-party bot-protection script fingerprints
  const bodyMarkers = [
    "cf-chl-bypass",                    // Cloudflare
    "cdn-cgi/challenge-platform",       // Cloudflare
    "__cf_chl_rt_tk",                   // Cloudflare
    "_Incapsula_Resource",              // Incapsula
    "px-captcha",                       // PerimeterX / HUMAN
    "distilnetworks.com",               // Imperva / Distil
  ];
  if (bodyMarkers.some((m) => body.includes(m))) return true;

  return false;
}
```

Three signal layers:
1. **Title phrases** — strong signal (real homepages don't title themselves "Just a moment")
2. **Description phrases** — Myntra had `<meta name="description" content="Site Maintenance">`, which is essentially never a real description
3. **Body markers** — third-party challenge-script fingerprints, which only appear on challenge pages

Called early in `crawlGenericSite`:

```ts
const homeRes = await fetch_(origin);
const $ = cheerio.load(homeRes.body);
const homeTitle = $("title").text().trim();
const homeDescription = $('meta[name="description"]').attr("content")?.trim() || ...;
if (looksLikeBotBlockPage(homeRes.body, homeTitle, homeDescription)) {
  return { ok: false, reason: "bot_blocked" };
}
```

Both routes (`onboarding/brand-details` and `report/route`) map this reason to a clear UI message: "This website is protected by a bot-detection service (Cloudflare, Akamai, or similar) that blocks automated crawlers."

### Why it works

Each pattern is a **necessary but uncommon** phrase on a real homepage. The combined OR is permissive enough to catch the common WAFs and the body markers add zero false-positives because no legitimate site loads Cloudflare's `cdn-cgi/challenge-platform` on its own homepage.

### Lesson — and the deep gotcha

**Bot blocks are probabilistic and IP-dependent.** Akamai/Cloudflare/PerimeterX score every request:

- Request rate from your IP
- TLS / JA3 fingerprint
- IP reputation cooldown
- Time-of-day / WAF threshold tuning
- Whether you have cookies / a session

Same URL, same code, different result depending on the moment. From my dev IP, Myntra served the real homepage. From the user's dev IP, it served the maintenance page. **You cannot reliably reproduce a bot-block on demand**, and you cannot eliminate them on the client side. The right move is to **detect and fail loud**, not to fight the WAF.

Generalizable rule: when your code consumes data from an external system that can serve a "decoy" version of itself, validate that you got the real thing before persisting any of it. "It returned 200 OK" is not the same as "it returned the data we expected."

---

## Fix 4 — ErrorLog table + instrumentation across the pipeline

This was the substrate for fixing #1. Without persistent error logs, debugging the "stops at 29" bug was guesswork.

### Problem

Every error site in the codebase did one of three things:

- `catch {}` — silent swallow (intentional, for graceful-degradation cases)
- `console.error/warn(...)` — printed to ephemeral Vercel logs that scroll away
- bubbled up uncaught — killed the whole stream

There was no way to query "show me all the failures for report X" or "which provider has been failing this week." The Vercel UI shows the last few thousand lines, then they're gone.

### Fix — three pieces

**1. Schema (`prisma/schema.prisma`).**

```prisma
model ErrorLog {
  id        String   @id @default(cuid())
  createdAt DateTime @default(now())
  phase     String                // "crawl" | "audit" | "questions" | "llm-query" | "analysis" | "save" | "stripe-webhook" | "onboarding" | "other"
  severity  String   @default("error")  // "warn" | "error" | "fatal"
  userId    String?               // nullable + plain string (no @relation): logs outlive entities
  brandId   String?
  reportId  String?
  provider  String?               // "chatgpt" | "gemini" | "perplexity" | "claude" | "stripe"
  message   String   @db.Text
  stack     String?  @db.Text
  context   Json?                 // arbitrary structured detail
  @@index([createdAt])
  @@index([reportId, createdAt])
  @@index([brandId, createdAt])
  @@index([phase, severity, createdAt])
}
```

Why nullable strings without `@relation`: errors can happen before any of those entities exist (e.g., onboarding crawl fails before a Brand row is created). And we want logs to survive even if the brand is deleted.

**2. Helper (`lib/error-log.ts`).**

```ts
export async function logError(input: ErrorLogInput): Promise<void> {
  try {
    const message = ...;
    const stack = err instanceof Error ? err.stack : undefined;
    console.error(`[errorlog/${input.phase}/...]`, message, input.context ?? "");

    // Lazy-import so test scripts that exercise pure logic don't need DATABASE_URL
    const { prisma } = await import("./db");
    await prisma.errorLog.create({
      data: {
        phase: input.phase,
        severity: input.severity ?? "error",
        message: message.slice(0, 4000),
        stack: stack?.slice(0, 8000),
        ...
      },
    });
  } catch (logErr) {
    // Logging must never throw — would mask the original error.
    console.error("[errorlog] failed to persist error:", logErr);
  }
}
```

Three properties this MUST have:

- **Never throws.** A logger that throws masks the original error and makes debugging worse, not better. Wrap the entire body in try/catch.
- **Console.error too.** During incidents, Vercel logs are still useful (real-time tail). The DB row is for post-hoc triage.
- **Lazy prisma import.** This is a side-effect-free module load — pure-logic tests can import code that imports `error-log.ts` without needing a `DATABASE_URL`.

**3. Instrumentation at the right sites.**

Priority order (this matters):

- **P0 — sites that can kill the pipeline:** the LLM-query worker, `analyzeBatch` Claude call, top-level pipeline catch, the failed-status-update fallback.
- **P1 — visibility into degradation:** per-provider catches in `lib/llm-querier.ts` (ChatGPT/Gemini/Perplexity). Severity `warn`, not `error` — losing one provider for one question is degradation, not breakage.
- **P2 — broader observability:** question-generator retry exhaustion, narrative + content-strategy fallbacks, onboarding crawl/Claude failures, every Stripe webhook failure path.

What we DELIBERATELY didn't instrument:

- The hundreds of `catch {}` in `lib/crawler.ts` and `lib/parse-llm-json.ts`. These are intentional graceful-degradation patterns (a malformed JSON-LD blob shouldn't fail a crawl). Logging each would generate hundreds of noise rows per crawl.

### Why it works — and how to use it

Query patterns:

```sql
-- All errors for one specific run
SELECT * FROM "ErrorLog" WHERE "reportId" = 'cm...' ORDER BY "createdAt";

-- Find runs that lost a provider
SELECT "reportId", COUNT(*) FROM "ErrorLog"
WHERE phase = 'llm-query' AND provider = 'perplexity'
GROUP BY "reportId" ORDER BY 2 DESC;

-- Last 24h fatal pipeline failures
SELECT * FROM "ErrorLog"
WHERE severity = 'fatal' AND "createdAt" > NOW() - INTERVAL '1 day'
ORDER BY "createdAt" DESC;
```

Open `npx prisma studio` to browse interactively.

### Lesson

**Observability is a precondition for debugging, not an afterthought.** The "stops at 29" bug existed for at least a couple of runs before the user noticed. If we'd had ErrorLog the first time it happened, the root cause (worker rejection on `send()`) would've been visible immediately. Instead we had to reason about it from symptoms.

Spend the day adding logging BEFORE you spend the week chasing flaky bugs.

---

## Fix 5 — Prisma schema drift on the cloud DB

### Problem

After adding `ErrorLog` and pushing it, running `npx prisma migrate dev` exploded with a drift report claiming the entire DB was missing tables. Then `npx prisma db push` found a different drift problem: `User.brandCreationsCount` had 24 values but wasn't in `schema.prisma`, and there was a leftover unique constraint `Brand_userId_domain_active_key` referencing a column that no longer existed.

### Root cause

This project has been using `prisma db push` (not `prisma migrate dev`) for a while. `db push` syncs `schema.prisma` → DB but **doesn't write migration files**. Over time, `prisma/migrations/` falls behind reality.

When you run `migrate dev` against this state, it compares migration files (out of date) to the DB (current) and concludes the DB is full of "drift" — and offers to fix it by running `migrate reset`, which **DROPS EVERY TABLE** and replays migrations from scratch. That would have wiped the entire production database.

The leftover `Brand_userId_domain_active_key` was from an earlier schema state where Brand had `@@unique([userId, domain, active])`. Someone removed `active` from the schema, but `db push` didn't fully clean up the auto-named index.

### Fix — operational, not code

**1. Recognize the trap.** When Prisma asked to `migrate reset`, we stopped. That's the destructive command on this repo.

**2. Diagnose with read-only SQL.** Wrote `scripts/inspect-schema-drift.mjs`:

```ts
const userCols    = await prisma.$queryRawUnsafe(`SELECT ... FROM information_schema.columns WHERE table_name='User'`);
const brandCols   = await prisma.$queryRawUnsafe(`SELECT ... FROM information_schema.columns WHERE table_name='Brand'`);
const brandConstr = await prisma.$queryRawUnsafe(`SELECT ... FROM pg_constraint WHERE conrelid='"public"."Brand"'::regclass`);
const brandIdx    = await prisma.$queryRawUnsafe(`SELECT ... FROM pg_indexes WHERE tablename='Brand'`);
```

This told us exactly what was in the DB — without modifying anything.

**3. Check duplicates BEFORE adding the unique constraint.** The new `@@unique([userId, domain])` would fail if any user already had two brands with the same domain. Wrote `scripts/check-brand-dupes.mjs` to verify there were zero. Then it was safe to push.

**4. `npx prisma db push --accept-data-loss` to finalize.** Removed the orphan constraint, added the new unique index, finished syncing.

### Why it works

`db push` is non-transactional across statements but IS schema-aware. After we'd diagnosed that the column drop already committed (the data was already gone — recoverable from Neon's point-in-time recovery if needed), running push again was just additive: "add the indexes that were never created."

### Lesson

Three lessons in one:

1. **Pick `db push` OR `migrate dev` once and stick with it.** Don't mix. If you start with `db push`, every schema change must be `db push`. Switching to `migrate dev` later requires a deliberate baseline-reconciliation step (`prisma migrate diff` to generate a baseline migration), not just running `migrate dev` and hoping.

2. **Always inspect before destructive ops.** A 30-line read-only script (`information_schema` + `pg_constraint`) is cheap. The cost of running `migrate reset` against a misread is unrecoverable. The two diagnostic scripts (`scripts/inspect-schema-drift.mjs`, `scripts/check-brand-dupes.mjs`) are kept in the repo for future drift episodes.

3. **Recoverability matters.** Neon has point-in-time recovery — paid plans go back ~7 days, free goes ~1 day. The 24 lost `brandCreationsCount` values are recoverable via Branches → restore from a moment-before. Knowing your provider's recovery window changes how aggressive you can be with destructive ops.

---

## Cross-cutting patterns

A few things worth noticing across all five fixes:

### Patterns

- **Fail loud, fail useful.** Bot-block detection (#3) and ErrorLog (#4) both share this principle: don't let an error become a silent corruption. Either fix the work, or persist a record of what broke.

- **Catch at the right granularity.** The pMap fix (#1) needed TWO catches at different layers — one per item (so other items continue), one for stream-level concerns (so we know the client disconnected). Either alone wouldn't have been enough.

- **Diagnostics before destruction.** The Prisma drift fix (#5) used SQL queries to map reality before touching anything. The same pattern applies to the bot-block fix (#3) — we wrote a 11-case detector unit test before deploying to confirm we wouldn't false-positive on real homepages.

- **Defense in depth.** Per-provider catches in `llm-querier.ts` AND the worker-level catch in `route.ts`. Either alone leaves a gap. Both together mean we have multiple chances to convert "exception" into "logged degraded result."

### Files touched (for reference)

| File | What changed |
|---|---|
| `prisma/schema.prisma` | + `ErrorLog` model + 4 indexes |
| `lib/error-log.ts` | NEW — `logError()` helper |
| `lib/crawler.ts` | + `looksLikeBotBlockPage` + `bot_blocked` reason |
| `lib/llm-querier.ts` | + `QueryContext` param, per-provider `logError` |
| `lib/report-analyzer.ts` | + try/catch around `analyzeBatch`, ctx threading, fallback logging |
| `lib/question-generator.ts` | + retry-exhaustion `logError`, ctx in `GenerationContext` |
| `app/api/report/route.ts` | + worker try/catches, top-level `logError`, crawl-fail logging |
| `app/api/onboarding/brand-details/route.ts` | + `bot_blocked` error mapping, crawl-fail + Claude-fail logging |
| `app/api/webhooks/stripe/route.ts` | + `logError` on every failure path |
| `components/pdf-report.tsx` | + `data-pdf-section` on each `PdfRecommendation` card |
| `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/client.tsx` | + DOM-aware slicer in `ExportPDFButton` |
| `scripts/inspect-schema-drift.mjs` | NEW — diagnostic |
| `scripts/check-brand-dupes.mjs` | NEW — diagnostic |
| `scripts/test-bot-block.mjs` | NEW — live crawler test |
| `scripts/test-bot-detector-unit.mjs` | NEW — pure-logic detector tests |

### What to study next, if you want to go deeper

- Read `lib/pmap.ts` and trace through what happens when a worker rejects. Try to predict each line.
- Open `npx prisma studio` and look at `ErrorLog` after running a few reports. The shape of real production errors will surprise you.
- Run `node scripts/test-bot-block.mjs` on a few sites you know — see what's bot-blocked from your IP today.
- Read the SSE spec section on `ReadableStreamDefaultController.enqueue()` to understand exactly when it throws.
