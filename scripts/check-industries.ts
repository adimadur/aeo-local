import { prisma } from "../lib/db";

async function main() {
  const rows = await prisma.brand.groupBy({
    by: ["industry"],
    _count: { _all: true },
    orderBy: { _count: { industry: "desc" } },
  });
  console.log("Total distinct industries:", rows.length);
  console.log("Total brands:", rows.reduce((s, r) => s + r._count._all, 0));
  console.log("---");
  for (const r of rows) {
    console.log(`${r._count._all}\t${JSON.stringify(r.industry)}`);
  }
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
