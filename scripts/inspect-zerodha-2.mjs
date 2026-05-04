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
const jiti = createJiti(process.cwd(), {
  interopDefault: true,
  esmResolve: true,
});
const { prisma } = jiti("./lib/db.ts");

const REPORT_ID = "cmofbx83v002qfj622ptfot8v";
const r = await prisma.report.findUnique({ where: { id: REPORT_ID } });

const perQ = r.perQuestion;
// Pick Q0 (best trading platforms India) for ChatGPT — should have Zerodha
// somewhere, but presumably scored as contextual.
const q0 = perQ[0];
console.log(`Q0: "${q0.question}" (cat=${q0.category})`);

for (const provider of ["chatgpt", "gemini", "perplexity"]) {
  const res = q0.results.find((x) => x.provider === provider);
  console.log(`\n--- ${provider} ---`);
  console.log(`mentionType:  ${res.mentionType}`);
  console.log(`score:        ${res.score}`);
  console.log(`citations:    ${(res.citations || []).length}`);
  const answer = res.answer || "";
  console.log(`answerLen:    ${answer.length}`);

  // Locate every occurrence of the strings we care about.
  const findAll = (needle) => {
    const out = [];
    const re = new RegExp(needle, "gi");
    let m;
    while ((m = re.exec(answer))) out.push(m.index);
    return out;
  };
  console.log(
    `'zerodha' positions:        ${JSON.stringify(findAll("zerodha"))}`,
  );
  console.log(`'kite' positions:           ${JSON.stringify(findAll("kite"))}`);
  console.log(`'kite.zerodha.com' present: ${answer.toLowerCase().includes("kite.zerodha.com")}`);
  console.log(`'login to kite by zerodha' present: ${answer.toLowerCase().includes("login to kite by zerodha")}`);
  console.log(`first 600 chars:`);
  console.log(answer.slice(0, 600));
}

// Cross-check: Q8 (branded — "Login to Kite by Zerodha reviews") — perplexity
// scored DIRECT here. Confirm what triggered it.
console.log(`\n\n========== Q8 (branded) ==========`);
const q8 = perQ[8];
console.log(`Q8: "${q8.question}"`);
for (const provider of ["chatgpt", "gemini", "perplexity"]) {
  const res = q8.results.find((x) => x.provider === provider);
  console.log(`\n--- ${provider} ---`);
  console.log(`mentionType:  ${res.mentionType}`);
  console.log(`score:        ${res.score}`);
  const answer = res.answer || "";
  console.log(`'kite.zerodha.com' present: ${answer.toLowerCase().includes("kite.zerodha.com")}`);
  console.log(`first 400 chars:`);
  console.log(answer.slice(0, 400));
}

// Also count brand-aliases / actual entity matches vs current scoring.
let zerodhaSubstring = 0;
let kiteSubstring = 0;
let kiteZerodhaSubstring = 0;
let scoredDirect = 0;
let scoredContextual = 0;
let scoredNone = 0;
let mentionsZerodhaButScoredNone = 0;
for (const q of perQ) {
  for (const res of q.results || []) {
    const a = (res.answer || "").toLowerCase();
    const hasZ = a.includes("zerodha");
    const hasKite = a.includes("kite");
    const hasKZ = a.includes("kite.zerodha.com");
    if (hasZ) zerodhaSubstring++;
    if (hasKite) kiteSubstring++;
    if (hasKZ) kiteZerodhaSubstring++;
    if (res.mentionType === "direct") scoredDirect++;
    if (res.mentionType === "contextual") scoredContextual++;
    if (res.mentionType === "none") {
      scoredNone++;
      if (hasZ) mentionsZerodhaButScoredNone++;
    }
  }
}
console.log(`\n\n========== AGGREGATE COUNTS (all 40q × 3p = 120) ==========`);
console.log(`answer contains 'zerodha':            ${zerodhaSubstring}`);
console.log(`answer contains 'kite':               ${kiteSubstring}`);
console.log(`answer contains 'kite.zerodha.com':   ${kiteZerodhaSubstring}`);
console.log(`scored DIRECT:                        ${scoredDirect}`);
console.log(`scored CONTEXTUAL:                    ${scoredContextual}`);
console.log(`scored NONE:                          ${scoredNone}`);
console.log(`scored NONE but answer has 'zerodha': ${mentionsZerodhaButScoredNone}`);

// What overallScore would we get if every contextual mention containing
// "zerodha" was promoted to direct (1.0 instead of 0.5)?
let scoreCurrent = 0;
let scoreIfFixed = 0;
let n = 0;
for (const q of perQ) {
  for (const res of q.results || []) {
    n++;
    scoreCurrent += res.score;
    const a = (res.answer || "").toLowerCase();
    const containsBrand = a.includes("zerodha") || a.includes("kite");
    if (containsBrand) scoreIfFixed += 1.0;
    else scoreIfFixed += 0.0;
  }
}
console.log(`\noverall score CURRENT:  ${Math.round((scoreCurrent / n) * 100)}`);
console.log(`overall score IF FIXED: ${Math.round((scoreIfFixed / n) * 100)}`);

await prisma.$disconnect();
