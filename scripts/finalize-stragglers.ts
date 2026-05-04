import { prisma } from "../lib/db";
import type { Industry } from "../lib/generation-constants";

const ASSIGNMENTS: { domain: string; industry: Industry; reason: string }[] = [
  { domain: "codepup.ai", industry: "Software & SaaS", reason: "AI website builder / SaaS" },
  { domain: "dyyota.com", industry: "Software & SaaS", reason: "AI agents / enterprise AI" },
  { domain: "thehouseofrare.com", industry: "Fashion & Apparel", reason: "premium clothing" },
  { domain: "walmart.com", industry: "Food & Beverage", reason: "Walmart's #1 revenue category is groceries" },
];

async function main() {
  for (const a of ASSIGNMENTS) {
    const res = await prisma.brand.updateMany({
      where: { domain: a.domain },
      data: { industry: a.industry },
    });
    console.log(`${a.domain} → ${a.industry} (${a.reason}) — updated ${res.count}`);
  }
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
