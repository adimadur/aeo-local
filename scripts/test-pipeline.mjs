// Pipeline verification — crawl + generate questions + run technical audit
// for a small brand set. Asserts plan success criteria.
//
// Usage:  node --experimental-strip-types --no-warnings scripts/test-pipeline.mjs
//
// Requires ANTHROPIC_API_KEY in env for question generation.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// Load .env.local so ANTHROPIC_API_KEY reaches the SDK.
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

// Use jiti's CJS require — handles extensionless TS imports cleanly.
const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });

const { crawlShopifyForAEO, aeoToSiteProfile } = jiti("./lib/crawler.ts");
const { generateQuestions } = jiti("./lib/question-generator.ts");
const { runTechnicalAudit } = jiti("./lib/technical-audit.ts");
const { QUESTION_CATEGORIES } = jiti("./lib/types.ts");

const __dirname = dirname(fileURLToPath(import.meta.url));

// Pick a representative mix: one rich catalog, one weaker catalog, one flat sitemap.
const BRANDS = [
  { name: "Taylor Stitch", url: "https://www.taylorstitch.com" },
  { name: "Nutrimuscle",   url: "https://eu.nutrimuscle.com" },
  { name: "Bombas",        url: "https://bombas.com" },
];

const TS = new Date().toISOString().replace(/[:.]/g, "-");

function fail(check, why) { return { ok: false, check, why }; }
function pass(check) { return { ok: true, check }; }

for (const brand of BRANDS) {
  console.log(`\n━━━━━━━━━━━━━━━━━━ ${brand.name} ━━━━━━━━━━━━━━━━━━`);

  // 1) Crawl
  const started = Date.now();
  const crawl = await crawlShopifyForAEO(brand.url, { topProductCount: 5, maxCollections: 15 });
  if (!crawl.ok) {
    console.error(`  ✗ crawl failed: ${crawl.reason}`);
    continue;
  }
  const aeo = crawl.profile;
  console.log(`  ✓ crawled in ${Date.now() - started}ms — ${aeo.productTypes.length} types, ${aeo.collections.length} collections`);

  // 2) Technical audit (parallel-friendly but serialized here for clarity)
  const auditStart = Date.now();
  const audit = await runTechnicalAudit(aeo);
  console.log(`  ✓ technical audit in ${Date.now() - auditStart}ms`);
  console.log(`    robots.txt fetched: ${audit.robots.fetched}`);
  const blocked = audit.robots.access.filter(a => !a.allowed);
  console.log(`    ai bots blocked: ${blocked.length > 0 ? blocked.map(b => b.bot).join(",") : "none"}`);
  console.log(`    llms.txt present: ${audit.llmsTxt.present} (${audit.llmsTxt.bytes}b)`);
  console.log(`    schema types: ${audit.schema.map(s => `${new URL(s.url).pathname}→${s.types.join("|") || "none"}`).join("  ")}`);
  console.log(`    freshness: ${audit.freshnessDays ?? "unknown"}d`);

  // 3) Generate questions
  const siteProfile = aeoToSiteProfile(aeo);
  const genStart = Date.now();
  let questions;
  try {
    questions = await generateQuestions(siteProfile, { aeo });
    console.log(`  ✓ generated ${questions.length} questions in ${Date.now() - genStart}ms`);
  } catch (err) {
    console.error(`  ✗ question generation failed: ${err.message}`);
    continue;
  }

  // 4) Assert success criteria
  const checks = [];
  if (questions.length >= 25) checks.push(pass(`≥25 questions (got ${questions.length})`));
  else checks.push(fail(`≥25 questions`, `got ${questions.length}`));

  const cats = new Set(questions.map(q => q.category));
  const enumCats = new Set(QUESTION_CATEGORIES);
  const invalidCats = [...cats].filter(c => !enumCats.has(c));
  if (invalidCats.length === 0) checks.push(pass(`all categories in enum`));
  else checks.push(fail(`categories in enum`, `invalid: ${invalidCats.join(",")}`));

  const personas = new Set(questions.filter(q => q.persona).map(q => q.persona));
  if (personas.size >= 3) checks.push(pass(`≥3 personas (${personas.size})`));
  else checks.push(fail(`≥3 personas`, `got ${personas.size}: ${[...personas].join(",")}`));

  const stages = new Set(questions.filter(q => q.stage).map(q => q.stage));
  if (stages.size >= 2) checks.push(pass(`≥2 journey stages (${stages.size})`));
  else checks.push(fail(`≥2 journey stages`, `got ${stages.size}: ${[...stages].join(",")}`));

  // Catalog-seeded discovery prompts
  const discoveryQs = questions.filter(q => q.category === "discovery");
  const seedTerms = [
    ...aeo.productTypes.slice(0, 10).map(t => t.toLowerCase()),
    ...aeo.collections.slice(0, 10).map(c => c.name.toLowerCase()),
  ];
  const seededDiscovery = discoveryQs.filter(q => {
    const lower = q.question.toLowerCase();
    return seedTerms.some(term => term && lower.includes(term.split(/\s+/)[0]));
  });
  if (seededDiscovery.length >= 3 || seedTerms.length === 0) {
    checks.push(pass(`≥3 catalog-seeded discovery prompts (${seededDiscovery.length})`));
  } else {
    checks.push(fail(`≥3 catalog-seeded discovery prompts`, `got ${seededDiscovery.length}`));
  }

  // Dedupe check — no near-duplicates in same category
  const tokenize = s => new Set(
    s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(t => t.length >= 3)
  );
  const overlap = (a, b) => {
    const ta = tokenize(a), tb = tokenize(b);
    if (!ta.size || !tb.size) return 0;
    let i = 0;
    for (const t of ta) if (tb.has(t)) i++;
    return i / (ta.size + tb.size - i);
  };
  let maxDup = 0;
  const byCat = new Map();
  for (const q of questions) {
    const list = byCat.get(q.category) || [];
    for (const other of list) maxDup = Math.max(maxDup, overlap(q.question, other.question));
    list.push(q);
    byCat.set(q.category, list);
  }
  if (maxDup < 0.7) checks.push(pass(`dedup max similarity ${maxDup.toFixed(2)} < 0.7`));
  else checks.push(fail(`dedup`, `max similarity ${maxDup.toFixed(2)} ≥ 0.7`));

  // Wave 1 audit-depth assertions
  if (audit.pages && audit.pages.length > 0) {
    checks.push(pass(`audit sampled ${audit.pages.length} pages`));
    const firstPage = audit.pages[0];
    if (firstPage && typeof firstPage.metaDescription === "object") {
      checks.push(pass(`pages include metaDescription signal`));
    } else {
      checks.push(fail(`pages include metaDescription signal`, `missing`));
    }
    if (firstPage && typeof firstPage.openGraph === "object") {
      checks.push(pass(`pages include openGraph signal`));
    } else {
      checks.push(fail(`pages include openGraph signal`, `missing`));
    }
  } else {
    checks.push(fail(`audit sampled pages`, `0`));
  }
  if (audit.schema.length > 0 && audit.schema.every((s) => Array.isArray(s.nodes))) {
    checks.push(pass(`schema snapshots include per-node detail`));
  } else {
    checks.push(fail(`schema.nodes`, `missing on one or more snapshots`));
  }
  if (audit.platformContext && typeof audit.platformContext.themeFamily === "string") {
    checks.push(
      pass(
        `platformContext detected (theme: ${audit.platformContext.themeFamily}, SEO apps: ${audit.platformContext.seoAppsDetected.join(",") || "none"})`,
      ),
    );
  } else {
    checks.push(fail(`platformContext`, `missing`));
  }
  // If AEO has >=2 products, audit should sample >1 product page.
  if (aeo.topProducts.length >= 2) {
    const productPagesSampled = audit.pages.filter((p) =>
      /\/products?\//.test(p.url),
    ).length;
    if (productPagesSampled >= 2) {
      checks.push(pass(`sampled ≥2 product pages (${productPagesSampled})`));
    } else {
      checks.push(
        fail(`sampled ≥2 product pages`, `only ${productPagesSampled}`),
      );
    }
  }

  console.log("\n  Checks:");
  for (const c of checks) {
    console.log(`    ${c.ok ? "✓" : "✗"} ${c.check}${c.why ? ` — ${c.why}` : ""}`);
  }

  // Dump output
  const base = `logs/pipeline-${aeo.domain}-${TS}`;
  writeFileSync(join(__dirname, "..", `${base}-aeo.json`), JSON.stringify(aeo, null, 2));
  writeFileSync(join(__dirname, "..", `${base}-audit.json`), JSON.stringify(audit, null, 2));
  writeFileSync(join(__dirname, "..", `${base}-questions.json`), JSON.stringify(questions, null, 2));
  console.log(`  📄 logs: ${base}-{aeo,audit,questions}.json`);
}

console.log("\nDone.");
