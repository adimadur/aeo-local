import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

// Load .env.local exactly the same way seed-new-report.mjs does.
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
const jiti = createJiti(process.cwd(), {
  interopDefault: true,
  esmResolve: true,
});
const { prisma } = jiti("./lib/db.ts");

// 1) Find Zerodha-ish brands.
const brands = await prisma.brand.findMany({
  where: {
    OR: [
      { domain: { contains: "zerodha", mode: "insensitive" } },
      { name: { contains: "zerodha", mode: "insensitive" } },
      { name: { contains: "kite", mode: "insensitive" } },
      { domain: { contains: "kite", mode: "insensitive" } },
    ],
  },
  select: {
    id: true,
    userId: true,
    name: true,
    domain: true,
    url: true,
    industry: true,
    products: true,
    country: true,
    brandAliases: true,
    description: true,
    createdAt: true,
  },
  orderBy: { createdAt: "desc" },
});

console.log(`\n=== BRANDS (Zerodha/Kite) =====================================`);
console.log(`found: ${brands.length}`);
for (const b of brands) {
  console.log("\n---");
  console.log(`id:           ${b.id}`);
  console.log(`name:         ${JSON.stringify(b.name)}`);
  console.log(`domain:       ${JSON.stringify(b.domain)}`);
  console.log(`url:          ${JSON.stringify(b.url)}`);
  console.log(`industry:     ${JSON.stringify(b.industry)}`);
  console.log(`products:     ${JSON.stringify(b.products)}`);
  console.log(`country:      ${JSON.stringify(b.country)}`);
  console.log(`brandAliases: ${JSON.stringify(b.brandAliases)}`);
  console.log(`description:  ${(b.description || "").slice(0, 200)}`);
  console.log(`createdAt:    ${b.createdAt.toISOString()}`);
}

if (brands.length === 0) {
  console.log("No Zerodha/Kite brand found. Exiting.");
  await prisma.$disconnect();
  process.exit(0);
}

// 2) Most recent report for the most recent brand.
const brand = brands[0];
const report = await prisma.report.findFirst({
  where: { brandId: brand.id },
  orderBy: { createdAt: "desc" },
});

if (!report) {
  console.log(`\nNo report found for brand ${brand.id}.`);
  await prisma.$disconnect();
  process.exit(0);
}

console.log(`\n=== LATEST REPORT =============================================`);
console.log(`reportId:     ${report.id}`);
console.log(`brandId:      ${report.brandId}`);
console.log(`status:       ${report.status}`);
console.log(`isPartial:    ${report.isPartial}`);
console.log(`startedAt:    ${report.startedAt?.toISOString?.() ?? report.startedAt}`);
console.log(`createdAt:    ${report.createdAt.toISOString()}`);
console.log(`failureReason:${report.failureReason}`);
console.log(`overallScore: ${report.overallScore}`);
console.log(`mentionRate:  ${report.mentionRate}`);
console.log(`citationRate: ${report.citationRate}`);
console.log(`avgPosition:  ${report.avgPosition}`);
console.log(`sentiment:    ${JSON.stringify(report.sentiment)}`);
console.log(`perLLM:       ${JSON.stringify(report.perLLM, null, 2)}`);

// 3) competitors
console.log(`\n=== COMPETITORS (top 15) ======================================`);
console.log(JSON.stringify(report.competitors, null, 2));

// 4) Per-question summary — counts and mention flags only, then drill into a few interesting ones.
const perQ = report.perQuestion ?? [];
console.log(`\n=== PER-QUESTION SUMMARY ======================================`);
console.log(`total questions: ${perQ.length}`);

const summary = perQ.map((q, i) => {
  const mentions = (q.results || []).map((r) => ({
    p: r.provider,
    m: r.mentionType,
    s: r.sentiment,
    score: r.score,
    citations: (r.citations || []).filter((c) => c.isTarget).length,
    answerLen: (r.answer || "").length,
  }));
  return { i, cat: q.category, q: q.question, mentions };
});

console.log("\nIndex | Category    | Mentioned by  | Question");
console.log("------|-------------|---------------|---------");
for (const s of summary) {
  const mentioned = s.mentions
    .filter((m) => m.m !== "none")
    .map((m) => `${m.p}(${m.m[0]})`)
    .join(",") || "-";
  console.log(
    `${String(s.i).padStart(5)} | ${s.cat.padEnd(11)} | ${mentioned.padEnd(13)} | ${s.q}`,
  );
}

// 5) Pick first BRANDED-category question and dump full responses — this is
// where Zerodha SHOULD have been mentioned.
const branded = perQ.find((q) => q.category === "branded");
if (branded) {
  console.log(`\n=== FULL RESPONSES — BRANDED Q ================================`);
  console.log(`Question: ${branded.question}`);
  for (const r of branded.results) {
    console.log(`\n--- ${r.provider} ---`);
    console.log(`mentionType:  ${r.mentionType}`);
    console.log(`mentionPos:   ${r.mentionPosition}`);
    console.log(`sentiment:    ${r.sentiment}`);
    console.log(`score:        ${r.score}`);
    console.log(`citations:    ${JSON.stringify(r.citations?.slice(0, 5))}`);
    console.log(`answer (first 1500 chars):`);
    console.log((r.answer || "(empty)").slice(0, 1500));
  }
}

// 6) Show first DISCOVERY question response to see whether Zerodha appears at all when prompt is unbranded
const discovery = perQ.find((q) => q.category === "discovery");
if (discovery) {
  console.log(`\n=== FULL RESPONSES — DISCOVERY Q ==============================`);
  console.log(`Question: ${discovery.question}`);
  for (const r of discovery.results) {
    console.log(`\n--- ${r.provider} ---`);
    console.log(`mentionType:  ${r.mentionType}`);
    console.log(`sentiment:    ${r.sentiment}`);
    console.log(`citations:    ${JSON.stringify(r.citations?.slice(0, 5))}`);
    console.log(`answer (first 1500 chars):`);
    console.log((r.answer || "(empty)").slice(0, 1500));
  }
}

// 7) Search ALL responses for the literal word "zerodha" — even if the
// scoring missed it, if the LLM said "zerodha" in any answer we want to see
// where the detector dropped it.
let answersMentioningZerodha = 0;
let answersMentioningKite = 0;
let directHits = 0;
let none = 0;
for (const q of perQ) {
  for (const r of (q.results || [])) {
    const a = (r.answer || "").toLowerCase();
    if (a.includes("zerodha")) answersMentioningZerodha++;
    if (a.includes("kite")) answersMentioningKite++;
    if (r.mentionType === "direct") directHits++;
    if (r.mentionType === "none") none++;
  }
}

console.log(`\n=== AGGREGATE TEXT SEARCH =====================================`);
console.log(`answers containing 'zerodha':       ${answersMentioningZerodha}`);
console.log(`answers containing 'kite':          ${answersMentioningKite}`);
console.log(`scored as direct mention:           ${directHits}`);
console.log(`scored as none (not mentioned):     ${none}`);

// 8) ErrorLog peek
const errors = await prisma.errorLog.findMany({
  where: { brandId: brand.id },
  orderBy: { createdAt: "desc" },
  take: 20,
});
console.log(`\n=== ERROR LOG (top 20) ========================================`);
console.log(`rows: ${errors.length}`);
for (const e of errors) {
  console.log(`${e.createdAt.toISOString()} | ${e.phase} | ${e.severity} | ${e.provider ?? "-"} | ${e.message.slice(0, 140)}`);
}

await prisma.$disconnect();
