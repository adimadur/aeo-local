// Re-runs the CONTEXTUAL classifier (Claude Haiku) on a Report's saved
// answers using the current — tightened — analyzer prompt. Direct mentions
// detected by substring match are preserved (gold standard); only
// contextual ↔ none rows can flip.
//
// Cost: ~one Haiku batch call per 5 questions × 3 providers. For a
// 40-question report that's ~8 batches ≈ $0.01 total. No re-querying of
// OpenAI/Gemini/Perplexity.
//
// Usage:
//   node scripts/reclassify-contextual.mjs <reportId>
//   node scripts/reclassify-contextual.mjs --dry-run <reportId>

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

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
const { analyzeBatch, detectDirectMention, detectMentionPosition } = jiti(
  "./lib/report-analyzer.ts",
);

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const reportId = args.find((a) => !a.startsWith("--"));
if (!reportId) {
  console.error("Usage: node scripts/reclassify-contextual.mjs [--dry-run] <reportId>");
  process.exit(1);
}

const report = await prisma.report.findUnique({
  where: { id: reportId },
  include: { brand: true },
});
if (!report) {
  console.error(`Report ${reportId} not found.`);
  process.exit(1);
}

const brand = report.brand;
const aliases = Array.isArray(brand.brandAliases) ? brand.brandAliases : [];
const siteProfile = {
  url: brand.url,
  domain: brand.domain,
  siteName: brand.name,
  brandAliases: aliases,
  description: brand.description ?? "",
  content: "",
  pages: [],
};

console.log(`\n=== reclassify report ${reportId} ===`);
console.log(`brand:       ${brand.name}`);
console.log(`domain:      ${brand.domain}`);
console.log(`aliases:     ${JSON.stringify(aliases)}`);
console.log(`dry run:     ${dryRun}`);
console.log(`before:      overallScore=${report.overallScore} mentionRate=${report.mentionRate} citationRate=${report.citationRate}`);

const perQ = report.perQuestion;

// Build BatchItems for analyzeBatch — group every question that has at
// least one non-empty answer.
const ANALYSIS_BATCH_SIZE = 5;
const batchItems = [];
for (let i = 0; i < perQ.length; i++) {
  const answers = (perQ[i].results || [])
    .filter((r) => (r.answer || "").length > 0)
    .map((r) => ({ provider: r.provider, answer: r.answer }));
  if (answers.length === 0) continue;
  batchItems.push({ questionIndex: i, answers });
}
const batches = [];
for (let i = 0; i < batchItems.length; i += ANALYSIS_BATCH_SIZE) {
  batches.push(batchItems.slice(i, i + ANALYSIS_BATCH_SIZE));
}
console.log(`\ndispatching ${batches.length} Haiku batch(es)...`);

// Run them sequentially — modest cost, avoids rate-limit issues.
const csByQ = new Map();
for (let i = 0; i < batches.length; i++) {
  const t0 = Date.now();
  const result = await analyzeBatch(batches[i], siteProfile, {
    reportId,
    brandId: brand.id,
  });
  const dt = Date.now() - t0;
  console.log(`  batch ${i + 1}/${batches.length} took ${dt}ms (${batches[i].length} questions)`);
  for (const [qIdx, providerMap] of result) csByQ.set(qIdx, providerMap);
}

// Apply the same merge logic analyzeReport uses: substring direct wins,
// then Claude contextual, else none.
let directKept = 0;
let contextualKept = 0;
let demotedToNone = 0;
let promotedToContextual = 0;
let nonesUnchanged = 0;
const allBrandsFound = [];

for (let i = 0; i < perQ.length; i++) {
  const csMap = csByQ.get(i) ?? new Map();
  for (const r of perQ[i].results || []) {
    const answer = r.answer || "";
    const directNow = answer
      ? detectDirectMention(answer, brand.domain, brand.name, aliases)
      : "none";
    const cs = csMap.get(r.provider);
    if (cs?.brandsFound) allBrandsFound.push(...cs.brandsFound);

    let newType;
    if (directNow === "direct") {
      newType = "direct";
    } else if (cs?.contextual === true) {
      newType = "contextual";
    } else {
      newType = "none";
    }

    const oldType = r.mentionType;
    if (oldType === "direct" && newType === "direct") directKept++;
    if (oldType === "contextual" && newType === "contextual") contextualKept++;
    if (oldType === "contextual" && newType === "none") demotedToNone++;
    if (oldType === "none" && newType === "contextual") promotedToContextual++;
    if (oldType === "none" && newType === "none") nonesUnchanged++;

    r.mentionType = newType;
    r.mentioned = newType !== "none";
    r.score = newType === "direct" ? 1.0 : newType === "contextual" ? 0.5 : 0;
    r.mentionPosition =
      newType === "direct"
        ? detectMentionPosition(answer, brand.domain, brand.name, aliases)
        : newType === "contextual"
          ? "mid"
          : "none";
    r.sentiment =
      newType === "none" ? "none" : cs?.sentiment ?? r.sentiment ?? "neutral";
  }
}

// Recompute aggregates.
const allResults = perQ.flatMap((q) => q.results || []);
const totalScore = allResults.reduce((s, r) => s + (r.score ?? 0), 0);
const overallScore = allResults.length
  ? Math.round((totalScore / allResults.length) * 100)
  : 0;
const mentionedQuestions = perQ.filter((q) =>
  (q.results || []).some((r) => r.mentioned),
).length;
const mentionRate = perQ.length
  ? Math.round((mentionedQuestions / perQ.length) * 100)
  : 0;
const totalMentions = allResults.filter((r) => r.mentioned).length;
const mentionsWithCitation = allResults.filter(
  (r) => r.mentioned && (r.citations || []).some((c) => c.isTarget),
).length;
const citationRate = totalMentions
  ? Math.round((mentionsWithCitation / totalMentions) * 100)
  : 0;

function mostCommonPos(positions) {
  const counts = { early: 0, mid: 0, late: 0 };
  for (const p of positions) counts[p] = (counts[p] || 0) + 1;
  if (counts.early >= counts.mid && counts.early >= counts.late) return "early";
  if (counts.mid >= counts.late) return "mid";
  return "late";
}
const allPos = allResults
  .filter((r) => r.mentionPosition && r.mentionPosition !== "none")
  .map((r) => r.mentionPosition);
const avgPosition = allPos.length ? mostCommonPos(allPos) : "none";

const providers = ["chatgpt", "gemini", "perplexity"];
const perLLM = providers.map((provider) => {
  const rs = perQ.flatMap((q) =>
    (q.results || []).filter((r) => r.provider === provider),
  );
  const totalP = rs.reduce((s, r) => s + (r.score ?? 0), 0);
  const mentionCount = rs.filter((r) => r.mentioned).length;
  const citationCount = rs.reduce(
    (s, r) => s + ((r.citations || []).filter((c) => c.isTarget).length),
    0,
  );
  const positions = rs
    .filter((r) => r.mentionPosition && r.mentionPosition !== "none")
    .map((r) => r.mentionPosition);
  const apos = positions.length ? mostCommonPos(positions) : "none";
  const score = rs.length ? Math.round((totalP / rs.length) * 100) : 0;
  return { provider, score, mentionCount, citationCount, avgPosition: apos };
});

const sentiment = {
  positive: allResults.filter((r) => r.sentiment === "positive").length,
  neutral: allResults.filter((r) => r.sentiment === "neutral").length,
  negative: allResults.filter((r) => r.sentiment === "negative").length,
};

console.log(`\nreclassify deltas:`);
console.log(`  direct kept:           ${directKept}`);
console.log(`  contextual kept:       ${contextualKept}`);
console.log(`  contextual → none:     ${demotedToNone}`);
console.log(`  none → contextual:     ${promotedToContextual}`);
console.log(`  none unchanged:        ${nonesUnchanged}`);
console.log(`\nafter:    overallScore=${overallScore} mentionRate=${mentionRate} citationRate=${citationRate}`);
console.log(`perLLM:   ${JSON.stringify(perLLM, null, 2)}`);

if (dryRun) {
  console.log(`\n(dry run — not saving)`);
} else {
  await prisma.report.update({
    where: { id: reportId },
    data: {
      overallScore,
      mentionRate,
      citationRate,
      avgPosition,
      sentiment,
      perLLM,
      perQuestion: perQ,
    },
  });
  console.log(`\n✓ saved.`);
}

await prisma.$disconnect();
