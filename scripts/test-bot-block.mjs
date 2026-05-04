// Tests `crawlSiteV2` across a variety of websites — bot-protected,
// plain generic, Shopify, and a dead host — to verify the new
// `bot_blocked` failure-reason detection.
//
// Run:  node scripts/test-bot-block.mjs
// No LLM cost, pure HTTP.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });

const { crawlSiteV2 } = jiti("./lib/crawler.ts");

const TARGETS = [
  // Expected bot_blocked — aggressive WAFs
  { name: "Myntra",     url: "https://www.myntra.com",     expect: "bot_blocked" },
  { name: "Amazon",     url: "https://www.amazon.com",     expect: "bot_blocked_or_ok" },
  { name: "Nike",       url: "https://www.nike.com",       expect: "bot_blocked_or_ok" },
  { name: "Reddit",     url: "https://www.reddit.com",     expect: "bot_blocked_or_ok" },
  { name: "TicketMaster", url: "https://www.ticketmaster.com", expect: "bot_blocked_or_ok" },

  // Expected ok — generic sites with no aggressive bot protection
  { name: "Wikipedia",  url: "https://www.wikipedia.org",  expect: "ok" },
  { name: "Example",    url: "https://example.com",        expect: "ok" },
  { name: "NY Times",   url: "https://www.nytimes.com",    expect: "ok" },

  // Expected ok — a small Shopify site (known good)
  { name: "Bombas",     url: "https://bombas.com",         expect: "ok" },

  // Expected fetch_failed
  { name: "Dead host",  url: "https://this-domain-really-does-not-exist-xyz123.com", expect: "fetch_failed" },
];

const results = [];

for (const target of TARGETS) {
  const started = Date.now();
  process.stdout.write(`${target.name.padEnd(14)} ${target.url.padEnd(62)} → `);
  let row = { ...target, durationMs: 0, result: null };
  try {
    const result = await crawlSiteV2(target.url, 3);
    row.durationMs = Date.now() - started;
    if (result.ok) {
      row.result = "ok";
      row.brandName = result.profile.brandName;
      row.description = (result.profile.description || "").slice(0, 80);
      row.platform = result.profile.platform;
      console.log(
        `OK  brand="${row.brandName}" platform=${row.platform} (${row.durationMs}ms)`,
      );
    } else {
      row.result = result.reason;
      console.log(`FAIL ${result.reason} (${row.durationMs}ms)`);
    }
  } catch (err) {
    row.result = "exception";
    row.error = err.message;
    console.log(`EXCEPTION ${err.message}`);
  }
  results.push(row);
}

// Verdict summary
console.log("\n━━━ SUMMARY ━━━");
console.log(
  "site           expected               actual                 name/reason",
);
for (const r of results) {
  const actual = r.result === "ok" ? "ok" : r.result;
  const matched =
    r.expect === "ok" ? r.result === "ok" :
    r.expect === "fetch_failed" ? r.result === "fetch_failed" :
    r.expect === "bot_blocked" ? r.result === "bot_blocked" :
    r.expect === "bot_blocked_or_ok" ? (r.result === "bot_blocked" || r.result === "ok") :
    false;
  const marker = matched ? "✓" : "✗";
  const detail = r.result === "ok" ? `"${r.brandName}"` : r.result;
  console.log(
    `${marker} ${r.name.padEnd(13)} ${r.expect.padEnd(22)} ${actual.padEnd(22)} ${detail}`,
  );
}

// Specifically for bot-block candidates: flag cases where we got ok but
// brandName looks junk (Site Maintenance, Access Denied, etc.) — that's the
// bug this PR fixes, so it should NEVER happen.
const junkPatterns = [/site maintenance/i, /access denied/i, /attention required/i, /just a moment/i, /robot/i];
const leaks = results.filter(
  (r) => r.result === "ok" && junkPatterns.some((rx) => rx.test(r.brandName || "")),
);
if (leaks.length) {
  console.log("\n✗ LEAKS — these returned ok with a junk brandName (bot-block detector missed):");
  for (const l of leaks) console.log(`  - ${l.name}: "${l.brandName}"`);
  process.exit(1);
} else {
  console.log("\n✓ No junk brandNames leaked through.");
}
