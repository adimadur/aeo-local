// Read-only DB inspection — print actual columns and constraints on
// User + Brand so we can see what's drifted from prisma/schema.prisma.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });

const { prisma } = jiti("./lib/db.ts");

const userCols = await prisma.$queryRawUnsafe(`
  SELECT column_name, data_type, is_nullable
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='User'
  ORDER BY ordinal_position;
`);
const brandCols = await prisma.$queryRawUnsafe(`
  SELECT column_name, data_type, is_nullable
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='Brand'
  ORDER BY ordinal_position;
`);
const brandConstraints = await prisma.$queryRawUnsafe(`
  SELECT conname, pg_get_constraintdef(oid) AS def
  FROM pg_constraint
  WHERE conrelid='"public"."Brand"'::regclass;
`);
const brandIndexes = await prisma.$queryRawUnsafe(`
  SELECT indexname, indexdef
  FROM pg_indexes
  WHERE schemaname='public' AND tablename='Brand';
`);
const errorLog = await prisma.$queryRawUnsafe(`
  SELECT to_regclass('"public"."ErrorLog"')::text AS exists;
`);

console.log("\n━━━ User columns ━━━");
console.table(userCols);
console.log("\n━━━ Brand columns ━━━");
console.table(brandCols);
console.log("\n━━━ Brand constraints ━━━");
console.table(brandConstraints);
console.log("\n━━━ Brand indexes ━━━");
console.table(brandIndexes);
console.log("\n━━━ ErrorLog table exists? ━━━");
console.log(errorLog);

await prisma.$disconnect();
