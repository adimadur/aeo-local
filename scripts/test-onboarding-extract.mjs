// Simulate the onboarding Claude call that extracts industry + products +
// country from a crawled profile. Confirms non-Shopify URLs produce enough
// data for onboarding to work.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const envFile = join(process.cwd(), ".env.local");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });

const { crawlSiteV2, aeoToSiteProfile } = jiti("./lib/crawler.ts");
const { parseLLMJson } = jiti("./lib/parse-llm-json.ts");
const Anthropic = (await import("@anthropic-ai/sdk")).default;

const url = process.argv[2] || "https://altifi.ai";

console.log(`━━━ Onboarding simulation for ${url} ━━━\n`);

// 1. Crawl
console.log("1/3 Crawl...");
const crawl = await crawlSiteV2(url, 5);
if (!crawl.ok) {
  console.error(`  ✗ crawl failed: ${crawl.reason}`);
  process.exit(1);
}
const aeo = crawl.profile;
console.log(`  ✓ brand: ${aeo.brandName}`);
console.log(`  ✓ platform: ${aeo.platform}`);
console.log(`  ✓ aliases: ${aeo.brandAliases.join(", ") || "(none)"}`);
console.log(`  ✓ description: ${aeo.description.slice(0, 100) || "(none)"}`);
console.log(`  ✓ topics: ${aeo.productTypes.join(", ") || "(none)"}`);

// 2. Build SiteProfile (what the onboarding endpoint passes to Claude)
const profile = aeoToSiteProfile(aeo);
console.log(`\n2/3 SiteProfile ready:`);
console.log(`   content length: ${profile.content.length}`);
console.log(`   content preview:`);
console.log(profile.content.slice(0, 500).split("\n").map((l) => `     ${l}`).join("\n"));

// 3. Claude extraction (the actual onboarding call)
console.log(`\n3/3 Claude industry/products/country extraction...`);
const anthropic = new Anthropic();
const prompt = `Given this website content, extract the industry and main products/services.

Website: ${url}
Name: ${profile.siteName}
Description: ${profile.description}

Content (first 4000 chars):
${profile.content.slice(0, 4000)}

Return JSON: { "industry": "string", "products": ["product1", "product2", ...], "country": "string" }
The country should be the primary market this brand targets (based on currency, shipping info, language, TLD).
Only JSON, no markdown fences, no other text.`;

const t0 = Date.now();
const response = await anthropic.messages.create({
  model: "claude-sonnet-4-20250514",
  max_tokens: 500,
  messages: [{ role: "user", content: prompt }],
});
const text = response.content[0].type === "text" ? response.content[0].text : "{}";
const parsed = parseLLMJson(text, {});
console.log(`  ✓ Claude responded in ${Date.now() - t0}ms\n`);

console.log("━━━ ONBOARDING PAYLOAD ━━━");
console.log(JSON.stringify({
  name: profile.siteName,
  description: profile.description,
  industry: parsed.industry || "(none)",
  products: Array.isArray(parsed.products) ? parsed.products.join(", ") : "(none)",
  country: parsed.country || "(none)",
  brandAliases: aeo.brandAliases,
  platform: aeo.platform,
}, null, 2));

// Sanity checks
console.log("\n━━━ SANITY CHECKS ━━━");
const checks = [];
if (profile.siteName && profile.siteName.length > 1) checks.push(`✓ name present (${profile.siteName})`);
else checks.push(`✗ name missing`);
if (parsed.industry) checks.push(`✓ industry extracted (${parsed.industry})`);
else checks.push(`✗ industry missing — Claude couldn't determine from content`);
if (Array.isArray(parsed.products) && parsed.products.length > 0) checks.push(`✓ products extracted (${parsed.products.length})`);
else checks.push(`✗ products missing`);
if (parsed.country) checks.push(`✓ country guessed (${parsed.country})`);
for (const c of checks) console.log(`  ${c}`);

const usable = profile.siteName && parsed.industry && Array.isArray(parsed.products) && parsed.products.length > 0;
console.log(`\n${usable ? "✅ Onboarding payload is USABLE" : "❌ Missing critical fields — onboarding would struggle"}`);
