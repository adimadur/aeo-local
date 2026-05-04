/**
 * Normalize Brand.industry values to the fixed INDUSTRIES list.
 *
 * Usage:
 *   npx dotenv-cli -e .env.local -- npx tsx scripts/normalize-industries.ts             # dry-run
 *   npx dotenv-cli -e .env.local -- npx tsx scripts/normalize-industries.ts --apply     # write
 *
 * Strategy: keyword-rule mapper over each of the 76 distinct existing strings.
 * Order matters — earlier rules win, so put more specific rules first.
 */
import { prisma } from "../lib/db";
import { INDUSTRIES, type Industry } from "../lib/generation-constants";

type Rule = { match: RegExp; bucket: Industry };

// Order matters: more specific rules first.
const RULES: Rule[] = [
  // Athletic apparel / activewear / yoga wear → Fashion (NOT Sports)
  { match: /athletic\s*(apparel|wear)|activewear|yoga\s*wear|fitness\s*clothing/i, bucket: "Fashion & Apparel" },

  // Sports gear / bicycles / sporting goods (after activewear rule)
  { match: /\b(sport|sporting|bicycle|cycling|outdoors?)\b/i, bucket: "Sports, Fitness & Outdoors" },
  { match: /fitness\s*retail/i, bucket: "Sports, Fitness & Outdoors" },

  // Fashion umbrella
  { match: /fashion|apparel|clothing|footwear|jewel(ry|lery)|luxury\s*lifestyle|merchandise|collectibles/i, bucket: "Fashion & Apparel" },

  // Health / beauty / wellness / supplements / baby
  { match: /health|beauty|wellness|supplement|nutritional|cosmetic|skincare|baby|childcare|ergonomic/i, bucket: "Health, Beauty & Wellness" },

  // Food / beverage
  { match: /food|beverage|drink|grocery|snack|coffee|tea|wine|spirits/i, bucket: "Food & Beverage" },

  // Home / furniture
  { match: /home|furnishing|furniture|garden|interior|decor/i, bucket: "Home & Furniture" },

  // Electronics / audio / EV / gaming hardware
  { match: /electronic|audio|gadget|consumer\s*electronics|electric\s*vehicle|automotive/i, bucket: "Electronics & Gadgets" },
  { match: /^gaming$/i, bucket: "Electronics & Gadgets" },
  { match: /musical\s*equipment/i, bucket: "Electronics & Gadgets" },

  // Education
  { match: /education|e-learning|elearning|training|tutoring|edtech/i, bucket: "Education & E-learning" },

  // Travel / hospitality
  { match: /travel|tourism|hospitality|vacation\s*rental|medical\s*tourism/i, bucket: "Travel & Hospitality" },

  // Financial services / fintech
  { match: /financial|fintech|payment|trading|investment|brokerage|banking|insurance/i, bucket: "Financial Services & Fintech" },

  // Software / SaaS / tech / AI / marketing tech / social media (catch-all near the end)
  { match: /software|saas|crm|no-?code|cloud\s*computing|identity\s*and\s*access|workflow\s*automation|marketing\s*technology|seo\/digital\s*marketing|ai[\s\/-]|technology|productivity|collaboration|social\s*media\s*platform|encyclopedia|information\s*services/i, bucket: "Software & SaaS" },

  // Generic "Retail" — leans e-comm. Flagged ambiguous below; default Fashion is wrong.
  // Real Estate — no clean home; closest is Home & Furniture.
  { match: /real\s*estate/i, bucket: "Home & Furniture" },
];

function classify(raw: string | null): { bucket: Industry | null; ambiguous: boolean } {
  if (!raw) return { bucket: null, ambiguous: false };
  for (const rule of RULES) {
    if (rule.match.test(raw)) return { bucket: rule.bucket, ambiguous: false };
  }
  return { bucket: null, ambiguous: true };
}

async function main() {
  const apply = process.argv.includes("--apply");

  const brands = await prisma.brand.findMany({
    select: { id: true, name: true, domain: true, industry: true },
  });

  // Group by raw industry to keep the report compact.
  const grouped = new Map<string, { ids: string[]; samples: string[] }>();
  for (const b of brands) {
    const key = b.industry ?? "<null>";
    const entry = grouped.get(key) ?? { ids: [], samples: [] };
    entry.ids.push(b.id);
    if (entry.samples.length < 3) entry.samples.push(b.domain);
    grouped.set(key, entry);
  }

  const skipExisting = new Set<string>(INDUSTRIES);

  let alreadyOk = 0;
  let willChange = 0;
  let nullSkipped = 0;
  const ambiguous: string[] = [];
  const updates: { from: string; to: Industry; count: number }[] = [];

  for (const [raw, info] of grouped) {
    if (raw === "<null>") {
      nullSkipped += info.ids.length;
      continue;
    }
    if (skipExisting.has(raw)) {
      alreadyOk += info.ids.length;
      continue;
    }
    const { bucket, ambiguous: amb } = classify(raw);
    if (amb || !bucket) {
      ambiguous.push(`${info.ids.length}× "${raw}" — samples: ${info.samples.join(", ")}`);
      continue;
    }
    updates.push({ from: raw, to: bucket, count: info.ids.length });
    willChange += info.ids.length;
  }

  // Sort updates by target bucket then count desc for readability.
  updates.sort((a, b) => a.to.localeCompare(b.to) || b.count - a.count);

  console.log("───────────────────────────────────────────────");
  console.log(`Mode: ${apply ? "APPLY (writes)" : "DRY-RUN"}`);
  console.log(`Total brands: ${brands.length}`);
  console.log(`Already on-list: ${alreadyOk}`);
  console.log(`Null industry (skipped): ${nullSkipped}`);
  console.log(`Will normalize: ${willChange}`);
  console.log(`Ambiguous (skipped): ${ambiguous.reduce((s, a) => s + parseInt(a), 0)}`);
  console.log("───────────────────────────────────────────────");
  console.log("\nProposed mapping:\n");
  let lastBucket = "";
  for (const u of updates) {
    if (u.to !== lastBucket) {
      console.log(`\n  → ${u.to}`);
      lastBucket = u.to;
    }
    console.log(`     ${u.count.toString().padStart(3)} × "${u.from}"`);
  }

  if (ambiguous.length) {
    console.log("\n\nAMBIGUOUS — left unchanged, please review:");
    for (const a of ambiguous) console.log(`  - ${a}`);
  }

  if (!apply) {
    console.log("\n(dry-run — no DB writes. Re-run with --apply to commit.)");
    await prisma.$disconnect();
    return;
  }

  console.log("\nApplying updates...");
  let updated = 0;
  for (const u of updates) {
    const res = await prisma.brand.updateMany({
      where: { industry: u.from },
      data: { industry: u.to },
    });
    updated += res.count;
    console.log(`  ${u.from} → ${u.to}: ${res.count}`);
  }
  console.log(`\nDone. Updated ${updated} brand rows.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
