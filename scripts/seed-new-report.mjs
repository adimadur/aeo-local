// Re-runs the full pipeline against an existing brand and saves a NEW Report
// row — so the dashboard + report page show the Wave 4 UI (technical signals
// panel, recommendation cards with Liquid snippets, etc.).
//
// Cost: ~$0.30–0.80 per run (same as E2E).
//
// Usage:
//   node scripts/seed-new-report.mjs <brandId> [promptCap]
//   node scripts/seed-new-report.mjs cmo42hbso00026062phu338nn 5
//
// To find a brandId: run `node scripts/seed-new-report.mjs --list`

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

// Load .env.local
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

const { prisma } = jiti("./lib/db.ts");
const { crawlShopifyForAEO, aeoToSiteProfile } = jiti("./lib/crawler.ts");
const { runTechnicalAudit } = jiti("./lib/technical-audit.ts");
const { generateQuestions } = jiti("./lib/question-generator.ts");
const { queryAllLLMs } = jiti("./lib/llm-querier.ts");
const { analyzeReport } = jiti("./lib/report-analyzer.ts");
const { pMap } = jiti("./lib/pmap.ts");

// ─── List brands mode ───
if (process.argv[2] === "--list") {
  const brands = await prisma.brand.findMany({
    select: {
      id: true,
      name: true,
      domain: true,
      url: true,
      isUnlocked: true,
      _count: { select: { reports: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  console.log("Available brands:\n");
  for (const b of brands) {
    console.log(
      `  ${b.isUnlocked ? "🔓" : "🔒"} ${b.id}  ${b.name.padEnd(30)} ${b.domain.padEnd(28)} reports=${b._count.reports}`,
    );
  }
  console.log("\nUsage: node scripts/seed-new-report.mjs <brandId> [promptCap]");
  await prisma.$disconnect();
  process.exit(0);
}

const brandId = process.argv[2];
const promptCap = Number(process.argv[3]) || 5;

if (!brandId) {
  console.error("Usage: node scripts/seed-new-report.mjs <brandId> [promptCap]");
  console.error("       node scripts/seed-new-report.mjs --list");
  process.exit(1);
}

const brand = await prisma.brand.findUnique({ where: { id: brandId } });
if (!brand) {
  console.error(`Brand ${brandId} not found.`);
  await prisma.$disconnect();
  process.exit(1);
}

console.log(`\n🌱 Seeding fresh report for: ${brand.name} (${brand.url})`);
console.log(`   brandId: ${brand.id}`);
console.log(`   prompts: ${promptCap} × 3 providers = ${promptCap * 3} LLM calls`);
console.log();

const section = (t) => console.log(`\n━━━ ${t} ━━━`);

// ─── Stage 1: Crawl ───
section("1. Crawl");
const crawl = await crawlShopifyForAEO(brand.url, { topProductCount: 5, maxCollections: 15 });
if (!crawl.ok) {
  console.error(`  ✗ crawl failed: ${crawl.reason}`);
  await prisma.$disconnect();
  process.exit(1);
}
const aeo = crawl.profile;
console.log(`  ✓ ${aeo.productTypes.length} types, ${aeo.collections.length} collections`);

// ─── Stage 2: Audit (parallel) ───
section("2. Technical audit");
const auditPromise = runTechnicalAudit(aeo);

// ─── Stage 3: Generate questions ───
section("3. Generate questions");
const siteProfile = aeoToSiteProfile(aeo);
siteProfile.siteName = brand.name;
siteProfile.domain = brand.domain;
const questions = await generateQuestions(siteProfile, {
  industry: brand.industry || undefined,
  products: brand.products || undefined,
  country: brand.country || undefined,
  aeo,
});
const capped = questions.slice(0, promptCap);
console.log(`  ✓ generated ${questions.length}, using ${capped.length}`);

const audit = await auditPromise;
console.log(`  ✓ audit: ${audit.pages.length} pages, theme=${audit.platformContext.themeFamily}`);

// ─── Stage 4: Query LLMs (parallel, concurrency=5) ───
section("4. Query LLMs");
let completed = 0;
const responses = await pMap(capped, 5, async (q, i) => {
  const r = await queryAllLLMs(q.question);
  const hits = r.filter(
    (x) =>
      !x.error &&
      (x.answer.toLowerCase().includes(brand.domain.toLowerCase()) ||
        x.answer.toLowerCase().includes(brand.name.toLowerCase())),
  ).length;
  completed++;
  console.log(`  [${completed}/${capped.length}] ${q.question.slice(0, 50)}… ${hits}/3 mentioned`);
  return r;
});

// ─── Stage 5: Analyze + build recs ───
section("5. Analyze + rules");
const report = await analyzeReport(siteProfile, capped, responses, { audit, aeo });
console.log(`  ✓ score=${report.overallScore}% · ${report.recommendations.length} recs`);

// ─── Stage 6: Save to Postgres ───
section("6. Save to DB");
const saved = await prisma.report.create({
  data: {
    brandId: brand.id,
    overallScore: report.overallScore,
    mentionRate: report.mentionRate,
    citationRate: report.citationRate,
    avgPosition: report.avgMentionPosition,
    sentiment: report.sentimentBreakdown,
    perLLM: report.perLLM,
    perQuestion: report.perQuestion,
    competitors: report.competitors,
    recommendations: report.recommendations,
    technicalAudit: report.technicalAudit ?? null,
    isPartial: false, // treat as a real full run so the UI doesn't paywall
  },
});
console.log(`  ✓ Report saved: ${saved.id}`);

console.log(`\n✅ Done!\n`);
console.log(`   Dashboard:  http://localhost:3000/dashboard/${brand.id}`);
console.log(`   Report:     http://localhost:3000/dashboard/${brand.id}/reports/${saved.id}\n`);
console.log(`   Visit either URL after \`npm run dev\` to see:`);
console.log(`   - Technical Signals panel with the new Wave 1 depth`);
console.log(`   - Recommendation cards with copyable Liquid snippets`);
console.log(`   - Severity + effort + impact chips`);
console.log(`   - "How to fix" expandable with step-by-step Shopify instructions\n`);

await prisma.$disconnect();
