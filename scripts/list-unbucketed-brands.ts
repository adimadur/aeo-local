import { prisma } from "../lib/db";
import { INDUSTRIES } from "../lib/generation-constants";

async function main() {
  const onList = INDUSTRIES as readonly string[];
  const brands = await prisma.brand.findMany({
    where: {
      OR: [
        { industry: null },
        { industry: { notIn: onList as string[] } },
      ],
    },
    select: { id: true, name: true, domain: true, industry: true, description: true },
  });
  console.log(`Unbucketed brands: ${brands.length}\n`);
  for (const b of brands) {
    console.log(`- ${b.domain} | name="${b.name}" | industry=${JSON.stringify(b.industry)}`);
    if (b.description) console.log(`    desc: ${b.description.slice(0, 200)}`);
    console.log(`    id: ${b.id}`);
  }
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
