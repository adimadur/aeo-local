// One-off cleanup for the Kite/Zerodha brand row(s) created before the
// crawler's login-title guard existed. Sets Brand.name = "Zerodha" and
// populates a minimal brandAliases set so detectDirectMention can find
// the brand inside saved LLM answers. Then re-rescores the latest report
// for that brand so the dashboard reflects the corrected score.

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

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

const brands = await prisma.brand.findMany({
  where: {
    OR: [
      { domain: { contains: "zerodha", mode: "insensitive" } },
      { name: { contains: "kite", mode: "insensitive" } },
    ],
  },
  orderBy: { createdAt: "desc" },
});
console.log(`Found ${brands.length} brand row(s) to repair.`);

const NEW_NAME = "Zerodha";
const NEW_ALIASES = [
  "Kite",
  "Kite by Zerodha",
  "Zerodha Kite",
  "Login to Kite by Zerodha",
];

// Phase 1 — update the brand rows and collect report ids in-memory.
const reportIds = [];
for (const b of brands) {
  console.log(`\n--- ${b.id} ---`);
  console.log(`  before: name="${b.name}" aliases=${JSON.stringify(b.brandAliases)}`);
  await prisma.brand.update({
    where: { id: b.id },
    data: { name: NEW_NAME, brandAliases: NEW_ALIASES },
  });
  console.log(`  after:  name="${NEW_NAME}" aliases=${JSON.stringify(NEW_ALIASES)}`);

  const r = await prisma.report.findFirst({
    where: { brandId: b.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, overallScore: true },
  });
  if (r) {
    console.log(`  queued rescore for report ${r.id} (was ${r.overallScore})`);
    reportIds.push(r.id);
  } else {
    console.log(`  no report — skipping rescore.`);
  }
}

await prisma.$disconnect();

// Phase 2 — fire the rescore script per report once we've released the DB.
for (const id of reportIds) {
  console.log(`\n=== rescoring report ${id} ===`);
  const out = spawnSync(
    process.execPath,
    [join(process.cwd(), "scripts", "rescore-report.mjs"), id],
    { stdio: "inherit" },
  );
  if (out.status !== 0) {
    console.error(`rescore exited with ${out.status}`);
    process.exit(out.status ?? 1);
  }
}
