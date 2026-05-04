// True end-to-end pipeline test.
//
// Runs the full production flow on one brand:
//   1. Crawl (Shopify AEO crawler)
//   2. Technical audit (in parallel)
//   3. Question generation (Claude) — capped for cost
//   4. LLM queries (ChatGPT + Gemini + Perplexity) for each prompt
//   5. Report analysis (sentiment, citations, competitors)
//   6. Rule engine + platform adapter → typed remediations
//   7. Final report assembly
//
// Cost: ~15 LLM calls for 5 prompts × 3 providers + ~4 Claude calls.
// Expect $0.30–0.80 per run.
//
// Usage:
//   node scripts/test-e2e.mjs                           # default: taylorstitch.com, 5 prompts
//   node scripts/test-e2e.mjs https://bombas.com 3      # custom URL + prompt count
//
// Requires ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_AI_API_KEY,
// PERPLEXITY_API_KEY in .env.local.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load .env.local into process.env
const envFile = join(process.cwd(), ".env.local");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });

const { crawlShopifyForAEO, aeoToSiteProfile } = jiti("./lib/crawler.ts");
const { runTechnicalAudit } = jiti("./lib/technical-audit.ts");
const { generateQuestions } = jiti("./lib/question-generator.ts");
const { queryAllLLMs } = jiti("./lib/llm-querier.ts");
const { analyzeReport } = jiti("./lib/report-analyzer.ts");
const { pMap } = jiti("./lib/pmap.ts");

// ─── CLI args ───

const url = process.argv[2] || "https://www.taylorstitch.com";
const promptCap = Number(process.argv[3]) || 5;

const TS = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = join(process.cwd(), "logs", `e2e-${new URL(url).hostname}-${TS}`);
mkdirSync(outDir, { recursive: true });

const log = (msg) => console.log(msg);
const dump = (name, obj) => {
  const path = join(outDir, `${name}.json`);
  writeFileSync(path, JSON.stringify(obj, null, 2));
  return path;
};

function section(title) {
  log(`\n━━━━━━━━━━━━ ${title} ━━━━━━━━━━━━`);
}

function timed(label) {
  const t0 = Date.now();
  return (extra = "") => {
    const ms = Date.now() - t0;
    log(`  ✓ ${label} in ${ms}ms${extra ? ` — ${extra}` : ""}`);
    return ms;
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// STAGE 1 — Crawl
// ═══════════════════════════════════════════════════════════════════════════

section(`Stage 1: Crawl ${url}`);
const crawlEnd = timed("crawled");
const crawl = await crawlShopifyForAEO(url, { topProductCount: 5, maxCollections: 15 });
if (!crawl.ok) {
  log(`  ✗ crawl failed: ${crawl.reason}`);
  dump("stage1-crawl-failed", crawl);
  process.exit(1);
}
const aeo = crawl.profile;
crawlEnd(`${aeo.productTypes.length} types, ${aeo.collections.length} collections, platform=${aeo.platform}`);
dump("stage1-aeo-profile", aeo);

// ═══════════════════════════════════════════════════════════════════════════
// STAGE 2 — Technical audit (in parallel with question gen below)
// ═══════════════════════════════════════════════════════════════════════════

section(`Stage 2: Technical audit`);
const auditEnd = timed("audited");
const auditPromise = runTechnicalAudit(aeo);

// ═══════════════════════════════════════════════════════════════════════════
// STAGE 3 — Generate questions
// ═══════════════════════════════════════════════════════════════════════════

section(`Stage 3: Generate questions (Claude)`);
const genEnd = timed("generated questions");
const siteProfile = aeoToSiteProfile(aeo);
let questions;
try {
  questions = await generateQuestions(siteProfile, { aeo });
} catch (err) {
  log(`  ✗ generation failed: ${err.message}`);
  process.exit(1);
}
genEnd(`${questions.length} total`);

// Cap the prompt set for cost.
const capped = questions.slice(0, promptCap);
log(`  Running LLMs against first ${capped.length}/${questions.length} prompts for cost control.`);
dump("stage3-questions-all", questions);
dump("stage3-questions-used", capped);

// Wait for audit now that it's not blocking anything.
const audit = await auditPromise;
auditEnd(`${audit.pages.length} pages sampled, theme=${audit.platformContext.themeFamily}`);
dump("stage2-technical-audit", audit);

// ═══════════════════════════════════════════════════════════════════════════
// STAGE 4 — Query all 3 LLMs per prompt
// ═══════════════════════════════════════════════════════════════════════════

section(`Stage 4: Query ChatGPT + Gemini + Perplexity (${capped.length} × 3 = ${capped.length * 3} calls, concurrency=5)`);
const queryEnd = timed("queried all LLMs");

let completedQ = 0;
const allResponses = await pMap(capped, 5, async (q) => {
  const tQ = Date.now();
  const responses = await queryAllLLMs(q.question);
  const hits = responses.filter(
    (r) =>
      !r.error &&
      (r.answer.toLowerCase().includes(aeo.domain.toLowerCase()) ||
        r.answer.toLowerCase().includes(aeo.brandName.toLowerCase())),
  ).length;
  completedQ++;
  log(`  [${completedQ}/${capped.length}] "${q.question.slice(0, 60)}"… ${Date.now() - tQ}ms · ${hits}/3 mentioned`);
  return responses;
});
queryEnd();
dump("stage4-llm-responses", allResponses);

// ═══════════════════════════════════════════════════════════════════════════
// STAGE 5 — Analyze + rules + remediation adapter
// ═══════════════════════════════════════════════════════════════════════════

section(`Stage 5: Analyze → rules → platform adapter`);
const analyzeEnd = timed("analyzed + built recs");
const report = await analyzeReport(siteProfile, capped, allResponses, {
  audit,
  aeo,
});
analyzeEnd(
  `score=${report.overallScore}%, mention=${report.mentionRate}%, cite=${report.citationRate}%, ${report.recommendations.length} recs`,
);
dump("stage5-final-report", report);

// ═══════════════════════════════════════════════════════════════════════════
// STAGE 6 — Verify contract compliance
// ═══════════════════════════════════════════════════════════════════════════

section(`Stage 6: Contract verification`);
const checks = [];
const ok = (name) => checks.push({ pass: true, name });
const bad = (name, why) => checks.push({ pass: false, name, why });

// AEOProfile shape
if (aeo.brandName && aeo.platform) ok("AEOProfile has brandName + platform");
else bad("AEOProfile", `brandName=${aeo.brandName}, platform=${aeo.platform}`);

// TechnicalAudit new-shape fields
if (Array.isArray(audit.pages) && audit.pages.length > 0) ok(`audit.pages populated (${audit.pages.length})`);
else bad("audit.pages", "empty");
if (audit.platformContext?.themeFamily) ok(`audit.platformContext.themeFamily = ${audit.platformContext.themeFamily}`);
else bad("audit.platformContext", "missing");
if (audit.schema.every((s) => Array.isArray(s.nodes))) ok("schema snapshots have .nodes[]");
else bad("schema.nodes", "missing on one or more");

// Per-page signals
const firstPage = audit.pages[0];
if (firstPage?.metaDescription && firstPage.openGraph) ok("page signals extracted");
else bad("page signals", "metaDescription or openGraph missing on first page");

// Questions: enum, persona, stage
const cats = new Set(questions.map((q) => q.category));
const enumValid = [...cats].every((c) =>
  ["discovery", "branded", "comparison", "alternatives", "use-case"].includes(c),
);
if (enumValid) ok(`question categories valid (${[...cats].join(",")})`);
else bad("question categories", [...cats].join(","));

const personas = new Set(questions.filter((q) => q.persona).map((q) => q.persona));
if (personas.size >= 3) ok(`≥3 personas (${personas.size})`);
else bad("personas", `${personas.size}`);

// Report shape
if (report.perLLM?.length === 3) ok("perLLM has all 3 providers");
else bad("perLLM", `${report.perLLM?.length}`);
if (report.perQuestion?.length === capped.length)
  ok(`perQuestion matches input (${report.perQuestion.length})`);
else bad("perQuestion", `${report.perQuestion?.length}`);

// Recommendations shape
for (const rec of report.recommendations) {
  if (!rec.intent) bad(`[${rec.id}] intent`, "missing");
  if (!rec.remediation) {
    bad(`[${rec.id}] remediation`, "missing");
    continue;
  }
  if (!rec.remediation.verify?.signal) bad(`[${rec.id}] verify.signal`, "empty");

  if (rec.remediation.kind === "shopify-theme-edit") {
    const allGoodFiles = rec.remediation.steps.every((s) => {
      if (!["theme-file-create", "theme-file-append", "theme-file-edit"].includes(s.kind))
        return true;
      return /^(sections|snippets|templates|layout|config|assets|locales)\//.test(s.file);
    });
    if (!allGoodFiles) bad(`[${rec.id}] theme file path`, "outside known dir");
  }
  if (rec.remediation.kind === "shopify-app-install") {
    const urlOk = rec.remediation.steps.every((s) => {
      if (s.kind !== "app-install") return true;
      return s.appStoreUrl.startsWith("https://apps.shopify.com/");
    });
    if (!urlOk) bad(`[${rec.id}] app URL`, "not Shopify App Store");
  }
}
if (report.recommendations.length > 0) {
  ok(`${report.recommendations.length} recommendations, all pass shape check`);
} else {
  ok("0 recommendations (site may be healthy — not a failure)");
}

// Print check results
log("");
for (const c of checks) {
  if (c.pass) log(`  ✓ ${c.name}`);
  else log(`  ✗ ${c.name} — ${c.why}`);
}

const failed = checks.filter((c) => !c.pass);
dump("stage6-contract-checks", { passed: checks.length - failed.length, failed });

// ═══════════════════════════════════════════════════════════════════════════
// STAGE 7 — Human-readable summary
// ═══════════════════════════════════════════════════════════════════════════

section(`Stage 7: Summary`);
log(`Brand: ${aeo.brandName} (${aeo.domain})`);
log(`Platform: ${aeo.platform} · Theme: ${audit.platformContext.themeFamily}`);
log(``);
log(`OVERALL SCORE: ${report.overallScore}%`);
log(`Mention rate:  ${report.mentionRate}%`);
log(`Citation rate: ${report.citationRate}%`);
log(`Avg position:  ${report.avgMentionPosition}`);
log(`Sentiment:     ${report.sentimentBreakdown.positive}+/${report.sentimentBreakdown.neutral}0/${report.sentimentBreakdown.negative}-`);
log(``);
log(`Per-LLM:`);
for (const l of report.perLLM) {
  log(`  ${l.provider.padEnd(12)} score=${l.score}%  mentions=${l.mentionCount}  citations=${l.citationCount}  pos=${l.avgPosition}`);
}
log(``);
log(`Top competitors (LLM-named):`);
for (const c of report.competitors.slice(0, 5)) {
  log(`  ${c.name.padEnd(30)} mentions=${c.mentionCount}  citations=${c.citationCount}`);
}
log(``);
log(`Recommendations (${report.recommendations.length}):`);
for (const rec of report.recommendations) {
  const kind = rec.remediation.kind;
  const tag =
    kind === "strategy-only" ? "STRATEGY" :
    kind === "shopify-admin-setting" ? "ADMIN   " :
    kind === "shopify-theme-edit" ? "THEME   " :
    kind === "shopify-app-install" ? "APP     " :
    kind === "shopify-bulk-product-update" ? "BULK    " :
    kind.toUpperCase().padEnd(8);
  log(`  [${rec.severity}] [${tag}] ${rec.title}`);
  log(`    intent: ${rec.intent} · effort: ${rec.remediation.effort} · impact: ${rec.remediation.impact}`);
  log(`    verify: ${rec.remediation.verify.signal}`);
}

log(``);
log(`📁 All artifacts dumped to: ${outDir}`);

if (failed.length > 0) {
  log(``);
  log(`❌ ${failed.length} contract check(s) failed.`);
  process.exit(1);
}
log(``);
log(`✅ All contract checks passed. Pipeline is healthy end-to-end.`);
