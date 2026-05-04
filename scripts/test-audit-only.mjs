// Smoke-test for crawler + technical audit only — no LLM calls.
// Verifies Wave 1 signals flow end-to-end against a real brand.
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });

const { crawlSiteV2 } = jiti("./lib/crawler.ts");
const { runTechnicalAudit } = jiti("./lib/technical-audit.ts");
const { runRecommendationRules } = jiti("./lib/report-analyzer.ts");

const __dirname = dirname(fileURLToPath(import.meta.url));

const url = process.argv[2] || "https://www.taylorstitch.com";

console.log(`Crawling ${url}...`);
const crawl = await crawlSiteV2(url, 5);
if (!crawl.ok) {
  console.error(`crawl failed: ${crawl.reason}`);
  process.exit(1);
}
const aeo = crawl.profile;
console.log(`  ✓ ${aeo.productTypes.length} types, ${aeo.collections.length} collections, platform=${aeo.platform}`);

console.log(`\nRunning technical audit...`);
const t0 = Date.now();
const audit = await runTechnicalAudit(aeo);
console.log(`  ✓ audit in ${Date.now() - t0}ms`);
console.log(`    pages sampled: ${audit.pages.length}`);
console.log(`    schema snapshots: ${audit.schema.length}`);
console.log(`    theme family: ${audit.platformContext.themeFamily}`);
console.log(`    SEO apps detected: ${audit.platformContext.seoAppsDetected.join(",") || "none"}`);
console.log(`    duplicateSchemaRisk: ${audit.platformContext.duplicateSchemaRisk}`);
console.log(`    freshness: ${audit.freshnessDays ?? "unknown"}d`);

console.log(`\nPer-page signals (first 3):`);
for (const p of audit.pages.slice(0, 3)) {
  console.log(`  ${p.url}`);
  console.log(`    meta desc: ${p.metaDescription.present ? `${p.metaDescription.length}ch ${p.metaDescription.inRange ? "✓" : "✗ out-of-range"}` : "✗ missing"}`);
  console.log(`    canonical: ${p.canonical.present ? `→ ${p.canonical.url}` : "✗ missing"}`);
  console.log(`    OG: title=${p.openGraph.title ? "✓" : "✗"} desc=${p.openGraph.description ? "✓" : "✗"} image=${p.openGraph.image ? "✓" : "✗"}`);
  console.log(`    H1 count: ${p.h1Count}`);
  console.log(`    SSR score: ${p.ssrScore.toFixed(2)}`);
}

console.log(`\nSchema field completeness:`);
for (const snap of audit.schema) {
  const short = snap.url.replace(aeo.url, "") || "/";
  if (snap.nodes.length === 0) {
    console.log(`  ${short} — no JSON-LD`);
    continue;
  }
  for (const n of snap.nodes) {
    const missing = n.missingRequired.length > 0 ? ` missing: ${n.missingRequired.join(",")}` : "";
    console.log(`  ${short} → ${n.type}${missing}`);
  }
}

console.log(`\nFiring rules with mock report...`);
const mockReport = {
  url: aeo.url, siteName: aeo.brandName,
  overallScore: 40, mentionRate: 35, citationRate: 20,
  avgMentionPosition: "mid",
  sentimentBreakdown: { positive: 3, neutral: 5, negative: 1 },
  perLLM: [
    { provider: "chatgpt", score: 40, mentionCount: 5, citationCount: 2, avgPosition: "mid" },
    { provider: "gemini", score: 35, mentionCount: 4, citationCount: 1, avgPosition: "late" },
    { provider: "perplexity", score: 30, mentionCount: 3, citationCount: 1, avgPosition: "mid" },
  ],
  perQuestion: [],
  competitors: [],
};

const recs = runRecommendationRules({ report: mockReport, audit, aeo });
console.log(`\n  ${recs.length} recommendations fired:`);
for (const r of recs) {
  console.log(`  [${r.severity}] ${r.title}`);
  console.log(`    intent: ${r.intent}`);
  console.log(`    kind:   ${r.remediation.kind}`);
  console.log(`    effort: ${r.remediation.effort} · impact: ${r.remediation.impact}`);
  console.log(`    verify: ${r.remediation.verify.signal}`);
  for (const s of r.remediation.steps.slice(0, 2)) {
    const summary =
      s.kind === "admin-path" ? `admin:${s.path}` :
      s.kind === "theme-file-create" ? `create:${s.file} (${s.content.length}ch)` :
      s.kind === "theme-file-append" ? `append:${s.file}` :
      s.kind === "app-install" ? `app:${s.appName} (${s.appStoreUrl})` :
      s.kind === "product-bulk-refresh" ? `bulk:${s.strategy} n=${s.count}` :
      s.kind === "content-edit" ? `content-brief` :
      s.kind;
    console.log(`      - ${s.kind} → ${summary}`);
  }
}

const out = `logs/audit-only-${aeo.domain}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(join(__dirname, "..", out), JSON.stringify({ aeo, audit, recs }, null, 2));
console.log(`\n📄 full output: ${out}`);
