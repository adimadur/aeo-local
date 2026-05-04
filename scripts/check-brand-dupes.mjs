import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });
const { prisma } = jiti("./lib/db.ts");

const dupes = await prisma.$queryRawUnsafe(`
  SELECT "userId", domain, COUNT(*)::int AS n
  FROM "Brand"
  GROUP BY "userId", domain
  HAVING COUNT(*) > 1
  ORDER BY n DESC;
`);
console.log(`(userId, domain) dupes: ${dupes.length}`);
console.table(dupes);
await prisma.$disconnect();
