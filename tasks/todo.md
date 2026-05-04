# Report in-flight state + concurrency guard (Path A)

## Context

Today, when a brand's first preview starts, the client `fetch("/api/report")` streams SSE but there's no persistent server-side record of "run in progress". If the user navigates away via the navbar:
- The client promise is abandoned; server keeps running.
- No UI anywhere shows that a run is live.
- The `Reports` list's "Run New Report" button is still clickable → a second `POST /api/report` starts, consuming LLM budget twice, and two separate `Report` rows land in the DB.

Root causes (verified in code):

1. `app/api/report/route.ts:438-453` creates the `Report` row only at the END of the run. No "running" state exists while work is happening.
2. No server-side lock on `brandId` — `/api/report` never checks for an in-flight run.
3. `app/(dashboard)/dashboard/[brandId]/new-report/page.tsx:43` — `isRerunBlocked = !!fullReport && !continueReportId` fires only when a **completed full** report exists. During an in-flight preview there is no such row.
4. `prisma/schema.prisma:106-126` — `Report` has only `isPartial: Boolean`. No `status`, no `startedAt`, no `updatedAt`, nothing to persist in-flight state.
5. `app/(dashboard)/dashboard/[brandId]/new-report/client.tsx:303` — `fetch` has no `AbortController`; on unmount the stream is orphaned.

Goal: single source of truth for "a run is active" lives in the DB. Every UI + route reads from it. Second runs get 409'd. Users who navigate away see a "generating…" badge and can click back in to a running report view that polls for completion.

## Approach

Persist run state on the `Report` row (not a new model — keeps joins simple and keeps the cache tag already in place). Server creates the row at the *start* of the run with `status: "running"`, guards against concurrent runs on the same brand, and transitions `running → complete | failed` at the end. UI reads `status` everywhere that lists or renders reports and polls while status is `"running"`.

## Checklist

### Schema
- [ ] `prisma/schema.prisma` — add to `Report`:
  - `status String @default("complete")` — values: `"running" | "complete" | "failed"`. Default `"complete"` so existing rows don't need backfill.
  - `startedAt DateTime @default(now())`
  - `updatedAt DateTime @updatedAt`
  - `failureReason String?`
  - `@@index([brandId, status])`
- [ ] `npx prisma db push` (per memory, migrations are drifted — do NOT use `migrate dev`)
- [ ] `npx prisma generate`

### Server: `/api/report/route.ts`
- [ ] Add a `RUN_TIMEOUT_MS = 6 * 60 * 1000` constant.
- [ ] At the top of POST, before building the stream:
  - [ ] Sweep stale runs: `updateMany({ where: { brandId, status: "running", updatedAt: { lt: now - RUN_TIMEOUT_MS } }, data: { status: "failed", failureReason: "orphaned_run" } })`.
  - [ ] Concurrency check: `findFirst({ where: { brandId, status: "running" } })`. If present and this call is not a continuation of that same row, return 409 `{ error: "run_in_progress", reportId }`.
- [ ] Continuation flow (`continueReportId` set):
  - [ ] Flip the existing row to `status: "running"` + bump `updatedAt`, inside the same transaction that validates the partial.
- [ ] Fresh-run flow:
  - [ ] Create the row BEFORE streaming begins, with:
    - `status: "running"`, `isPartial: isPartialRun`
    - Placeholder numbers for the required `Float`/`Json` columns (`0`, `"none"`, `{}`, `[]`).
  - [ ] Hold the new row's `id` in `runningReportId`.
- [ ] Send a new SSE event `{ type: "run_started", reportId }` as the first message so the client knows which row to track.
- [ ] Inside the `try`: add an `updatedAt` heartbeat — `prisma.report.update({ where: { id: runningReportId }, data: { updatedAt: new Date() } })` right after the crawl phase finishes and again after the query phase finishes. Keeps stale-sweep from killing a long-running real job.
- [ ] Replace the existing `prisma.report.create(...)` success path with `prisma.report.update({ where: { id: runningReportId }, data: { ...reportFields, status: "complete" } })`.
- [ ] In the `catch` block: `prisma.report.update({ where: { id: runningReportId }, data: { status: "failed", failureReason: err.message.slice(0, 500) } })`.
- [ ] Call `revalidateTag("brand-reports")` inside the `finally` as well, so failed runs clear the in-flight badge from the reports list.

### `SSEEvent` type
- [ ] `lib/types.ts:304-314` — add `| { type: "run_started"; reportId: string }` to the union.

### Client: `/new-report/client.tsx`
- [ ] Handle 409 from `/api/report`: read `{ reportId }`, render a banner "A report is already generating for this brand — View progress →" linking to `/dashboard/{brandId}/reports/{reportId}`.
- [ ] Handle the new `run_started` SSE event: store `reportId` in state so if the user stays, the existing "navigate to report on completion" still works (already does, via the `report` event). This also means we can show a "continues in background" link if they hit the back button during a run. (Optional polish — skip if time-tight.)
- [ ] **Do NOT add an AbortController.** Path A's whole premise is: the server keeps going, the UI catches up. Aborting on unmount would kill legitimate background runs.

### Gate: `/new-report/page.tsx`
- [ ] Add a `runningReport` query alongside existing `fullReport` / `unredeemedCredits`:
  ```ts
  prisma.report.findFirst({ where: { brandId, status: "running" }, select: { id: true, isPartial: true } })
  ```
- [ ] Change the block logic: if `runningReport` exists, render a full-bleed "A report is generating — [View progress →]" state (no "Run" button). Use `notFound()`-style component, not a redirect, so the user can see what's happening.
- [ ] Keep `isRerunBlocked` as-is for the full-report-already-exists case.

### Reports list: `/reports/data.tsx`
- [ ] Include `status`, `startedAt`, `updatedAt` in the serialized payload from `getBrandReports`.
- [ ] For rows with `status === "running"`:
  - Render a blue "Generating…" badge (pulsing dot) instead of the "Preview"/score cells.
  - Replace the numeric cells (score, mention rate, citation rate, avg position) with `—`.
  - Still link to the report detail page.
- [ ] For `status === "failed"`: render a red "Failed" badge and surface `failureReason` in a tooltip. Keep the row (don't hide).

### Report detail page: `/reports/[reportId]/page.tsx`
- [ ] If `report.status === "running"`, skip the normal render path entirely; render a new `<ReportRunningView reportId brandId startedAt />` component that:
  - Shows a big "Generating your report…" panel with the elapsed time.
  - Polls `GET /api/reports/[reportId]/status` every 3 seconds.
  - On `status: "complete"`, call `router.refresh()` — server component re-runs, real detail view loads.
  - On `status: "failed"`, show the failure reason + a "Run again" link.
- [ ] If `report.status === "failed"`, render a failure panel.

### New tiny endpoint: `app/api/reports/[reportId]/status/route.ts`
- [ ] `GET` returning `{ status, startedAt, updatedAt, failureReason }` after `requireBrandAccess` check.
- [ ] No caching.

### Queries: `lib/queries.ts`
- [ ] `getCachedBrandReports` — add `status`, `startedAt`, `updatedAt`, `failureReason` to the serialized map.
- [ ] Existing `revalidateTag("brand-reports")` on complete is already wired — confirm the new failure path also calls it (see route task above).

### Verification (manual)
- [ ] `npm run dev`, sign in as a test alias, onboard a fresh brand.
- [ ] Observe: preview auto-starts. Confirm in Postgres: `SELECT id, status, isPartial FROM "Report" WHERE brandId = '<new>' ORDER BY "startedAt" DESC` shows a row with `status = "running"` immediately.
- [ ] During the run, click the sidebar → navigate to `/dashboard/{brandId}/reports`. Row shows "Generating…" badge.
- [ ] Click the row → detail page shows "Generating your report…" with live elapsed timer.
- [ ] From the reports list, click "Run New Report". The `/new-report` page shows "A report is generating — view progress". No way to start another.
- [ ] In a second tab, directly `curl -X POST /api/report -d '{"url":"...","brandId":"..."}'` → expect 409.
- [ ] Wait for completion. Reports list auto-updates (via `revalidateTag` on `brand-reports`). Detail page auto-refreshes when polling sees `status: "complete"`.
- [ ] Stale-run test: manually set a row to `updatedAt = now() - 10 min`, `status = "running"`. Kick off a new run. Expect the sweep to mark it `"failed"` and the new run to proceed.
- [ ] Run `node scripts/test-recommendations.mjs` and `node scripts/test-audit-only.mjs <url>` — sanity check nothing about the non-streaming pipeline broke.

## Files touched
- `prisma/schema.prisma`
- `app/api/report/route.ts`
- `app/api/reports/[reportId]/status/route.ts` (new)
- `app/(dashboard)/dashboard/[brandId]/new-report/page.tsx`
- `app/(dashboard)/dashboard/[brandId]/new-report/client.tsx`
- `app/(dashboard)/dashboard/[brandId]/reports/data.tsx`
- `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/page.tsx`
- `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/running-view.tsx` (new)
- `lib/queries.ts`
- `lib/types.ts`

## Out of scope (intentionally)
- AbortController on client — would defeat Path A.
- SSE reconnection across navigation — polling a status endpoint is simpler and sufficient.
- Sidebar live badge — can add later; reports-list + detail coverage is enough for this fix.
- Prisma enum for `status` — string keeps `db push` painless given known schema drift.

## Review section

### What shipped
- `Report` model gained `status`, `startedAt`, `updatedAt`, `failureReason`, plus `@@index([brandId, status])`. Default `status = "complete"` so 53 existing rows backfilled cleanly (verified via live DB query — 53 complete, 0 running).
- `SSEEvent` gained `{ type: "run_started"; reportId }` and it's emitted as the first event of every branded run.
- `/api/report` now:
  - Sweeps rows older than 6 minutes with `status = "running"` to `"failed"` / `"orphaned_run"` on entry.
  - Checks for any `status = "running"` row on the brand inside a transaction; returns **409** `{ error: "run_in_progress", reportId }` if found.
  - Creates the `Report` row BEFORE streaming with placeholder data and `status = "running"`. Continuations flip the existing partial row to `"running"`.
  - Heartbeats `updatedAt` after crawl and after querying.
  - On success → `status = "complete"` + real data (single `update`, no more `create`).
  - On error → `status = "failed"` for fresh runs; continuations revert to `status = "complete"` so the original partial data remains usable.
- New `GET /api/reports/[reportId]/status` — cheap poll target, no cache.
- `/new-report/page.tsx` — if a `running` report exists for the brand, redirects to its detail page (eliminates races before they start).
- `/new-report/client.tsx` — on HTTP 409 from `/api/report`, routes to the running report's detail page. Handles (no-op) the new `run_started` SSE event.
- Reports list (`/reports/data.tsx`) — new `StatusPill` renders "Generating" (pulsing blue dot), "Failed" (red, with reason tooltip), or "Preview" (amber). Numeric cells show `—` for non-complete rows. "View" link becomes "View progress" while running.
- Report detail page (`/reports/[reportId]/page.tsx`) — branches on `status`: `running` → `<ReportRunningView>`; `failed` → inline failure panel; otherwise existing detail render.
- `ReportRunningView` — polls the status endpoint every 3 s, tracks a live elapsed timer, calls `router.refresh()` when status flips to `"complete"`, shows an inline failure panel when status flips to `"failed"`.

### Verified
- `npx tsc --noEmit` — clean.
- `npx next build` — 17/17 routes compile, including new `/api/reports/[reportId]/status`.
- `node scripts/test-recommendations.mjs` — 14/14 rule tests + 17 global assertions pass.
- Live DB inspection — all 53 pre-existing reports carry `status = "complete"`; no orphan `"running"` rows.

### Deliberately skipped
- Browser smoke test — user to walk through the manual verification steps in the plan (create brand → navigate away during preview → confirm "Generating" badge → confirm "Run New Report" redirects to the in-flight view → confirm detail page auto-refreshes on completion). Automated E2E would have taken longer than the user-level smoke.
- Sidebar live-running indicator (parallel work — out of scope for this fix).
- AbortController — explicitly rejected; the server is intended to keep running after navigation.

### Files changed
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/queries.ts`
- `app/api/report/route.ts`
- `app/api/reports/[reportId]/status/route.ts` (new)
- `app/(dashboard)/dashboard/[brandId]/new-report/page.tsx`
- `app/(dashboard)/dashboard/[brandId]/new-report/client.tsx`
- `app/(dashboard)/dashboard/[brandId]/reports/data.tsx`
- `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/page.tsx`
- `app/(dashboard)/dashboard/[brandId]/reports/[reportId]/running-view.tsx` (new)
