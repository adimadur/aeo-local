// Re-runs the mention detection on a Report's saved answers using the
// CURRENT detection logic + brand aliases. No LLM calls — just walks
// Report.perQuestion[].results[].answer through detectDirectMention /
// detectMentionPosition and recomputes the aggregates.
//
// Usage:
//   node scripts/rescore-report.mjs <reportId>
//   node scripts/rescore-report.mjs cmofbx83v002qfj622ptfot8v
//
// Idempotent. Preserves the LLM judgements ("contextual" / sentiment) —
// only flips "contextual" to "direct" when the new substring check matches.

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
const { detectDirectMention, detectMentionPosition } = jiti("./lib/report-analyzer.ts");

const reportId = process.argv[2];
if (!reportId) {
  console.error("Usage: node scripts/rescore-report.mjs <reportId>");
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
const domain = brand.domain;
const siteName = brand.name;
const aliases = Array.isArray(brand.brandAliases)
  ? brand.brandAliases
  : [];

console.log(`\n=== rescoring report ${reportId} ===`);
console.log(`brand:    ${brand.name}`);
console.log(`domain:   ${domain}`);
console.log(`aliases:  ${JSON.stringify(aliases)}`);
console.log(`before:   overallScore=${report.overallScore} mentionRate=${report.mentionRate} citationRate=${report.citationRate}`);

const perQ = report.perQuestion;
let promotedToDirect = 0;
let demotedToContextual = 0;
let promotedFromNone = 0;

for (const q of perQ) {
  for (const r of q.results || []) {
    const answer = r.answer || "";
    if (!answer) continue;

    const newDirect = detectDirectMention(answer, domain, siteName, aliases);
    const oldType = r.mentionType;

    if (newDirect === "direct") {
      if (oldType === "contextual") promotedToDirect++;
      else if (oldType === "none") promotedFromNone++;
      r.mentionType = "direct";
      r.score = 1.0;
      r.mentioned = true;
      r.mentionPosition = detectMentionPosition(answer, domain, siteName, aliases);
      // Sentiment was previously assigned only when mentioned; keep it.
      if (!r.sentiment || r.sentiment === "none") r.sentiment = "neutral";
    } else if (oldType === "direct") {
      // Was direct under old logic but no longer matches — shouldn't happen
      // since we only ADD signals, but keep score consistent.
      demotedToContextual++;
      r.mentionType = "contextual";
      r.score = 0.5;
      r.mentioned = true;
      r.mentionPosition = "mid";
    }
    // else: leave contextual / none as they were.
  }
}

// Recompute aggregates.
const allResults = perQ.flatMap((q) => q.results || []);
const totalScore = allResults.reduce((sum, r) => sum + (r.score ?? 0), 0);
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
const allPositions = allResults
  .filter((r) => r.mentionPosition && r.mentionPosition !== "none")
  .map((r) => r.mentionPosition);
const avgPosition = allPositions.length ? mostCommonPos(allPositions) : "none";

// Per-LLM rollup.
const providers = ["chatgpt", "gemini", "perplexity"];
const perLLM = providers.map((provider) => {
  const rs = perQ.flatMap((q) =>
    (q.results || []).filter((r) => r.provider === provider),
  );
  const totalP = rs.reduce((s, r) => s + (r.score ?? 0), 0);
  const mentionCount = rs.filter((r) => r.mentioned).length;
  const citationCount = rs.reduce(
    (s, r) =>
      s + ((r.citations || []).filter((c) => c.isTarget).length),
    0,
  );
  const positions = rs
    .filter((r) => r.mentionPosition && r.mentionPosition !== "none")
    .map((r) => r.mentionPosition);
  const apos = positions.length ? mostCommonPos(positions) : "none";
  const score = rs.length ? Math.round((totalP / rs.length) * 100) : 0;
  return { provider, score, mentionCount, citationCount, avgPosition: apos };
});

// Sentiment.
const sentiment = {
  positive: allResults.filter((r) => r.sentiment === "positive").length,
  neutral: allResults.filter((r) => r.sentiment === "neutral").length,
  negative: allResults.filter((r) => r.sentiment === "negative").length,
};

console.log(`\nrescore deltas:`);
console.log(`  contextual → direct:  ${promotedToDirect}`);
console.log(`  none → direct:        ${promotedFromNone}`);
console.log(`  direct → contextual:  ${demotedToContextual} (should be 0)`);
console.log(`\nafter:    overallScore=${overallScore} mentionRate=${mentionRate} citationRate=${citationRate}`);
console.log(`perLLM:   ${JSON.stringify(perLLM, null, 2)}`);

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

await prisma.$disconnect();
