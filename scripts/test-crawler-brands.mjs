// Test runner: crawl 10 major e-commerce brands and report on output quality.
// Invokes crawlShopifyForAEO directly, captures timing + results.
import { pathToFileURL } from "node:url";
import { register } from "node:module";
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

register("jiti/register", pathToFileURL("./"));

const { crawlShopifyForAEO, detectShopify } = await import("../lib/crawler.ts");

const __dirname = dirname(fileURLToPath(import.meta.url));

const BRANDS = [
  { name: "Allbirds",      url: "https://www.allbirds.com" },
  { name: "Gymshark",      url: "https://www.gymshark.com" },
  { name: "Taylor Stitch", url: "https://www.taylorstitch.com" },
  { name: "Steve Madden",  url: "https://www.stevemadden.com" },
  { name: "OddBalls",      url: "https://www.myoddballs.com" },
  { name: "Nutrimuscle",   url: "https://eu.nutrimuscle.com" },
  { name: "PopSockets",    url: "https://www.popsockets.com" },
  { name: "MVMT",          url: "https://www.mvmt.com" },
  { name: "Bombas",        url: "https://bombas.com" },
  { name: "Hiut Denim",    url: "https://hiutdenim.co.uk" },
];

const results = [];

for (const brand of BRANDS) {
  const started = Date.now();
  const row = { brand: brand.name, url: brand.url, ok: false };
  try {
    console.log(`\n━━━ ${brand.name} (${brand.url}) ━━━`);
    const shopify = await detectShopify(brand.url);
    row.shopifyDetected = shopify;
    console.log(`  shopify detected: ${shopify}`);

    const result = await crawlShopifyForAEO(brand.url, { topProductCount: 5, maxCollections: 15 });
    row.durationMs = Date.now() - started;
    row.resultOk = result.ok;
    if (!result.ok) {
      row.failReason = result.reason;
      row.brandName = result.partial?.brandName || brand.name;
      console.error(`  ✗ crawl failed: ${result.reason}`);
      results.push(row);
      continue;
    }
    const profile = result.profile;
    row.ok = true;
    row.brandName = profile.brandName;
    row.brandAliases = profile.brandAliases;
    row.description = profile.description?.slice(0, 120);
    row.aboutContentLen = profile.aboutContent?.length || 0;
    row.productTypes = profile.productTypes;
    row.productTypesCount = profile.productTypes.length;
    row.collectionsCount = profile.collections.length;
    row.collectionsSample = profile.collections.slice(0, 6).map(c => c.name);
    row.subBrands = profile.subBrands;
    row.totalProductCount = profile.totalProductCount;
    row.priceRange = profile.priceRange;
    row.topProductsCount = profile.topProducts.length;
    row.topProductsSample = profile.topProducts.slice(0, 3).map(p => ({ name: p.name, price: p.price, currency: p.priceCurrency }));
    row.isShopify = profile.isShopify;
  } catch (err) {
    row.error = err?.message || String(err);
    row.durationMs = Date.now() - started;
    console.error(`  ✗ FAIL: ${row.error}`);
  }
  results.push(row);
}

const outPath = join(__dirname, "..", "logs", `crawler-test-report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(outPath, JSON.stringify(results, null, 2));
console.log(`\n\nReport saved: ${outPath}`);

console.log("\n=== SUMMARY ===");
for (const r of results) {
  console.log(
    `${r.ok ? "✓" : "✗"} ${r.brand.padEnd(15)} ` +
    `shopify=${r.shopifyDetected} ` +
    `types=${r.productTypesCount ?? "-"} ` +
    `colls=${r.collectionsCount ?? "-"} ` +
    `prods=${r.totalProductCount ?? "-"} ` +
    `top=${r.topProductsCount ?? "-"} ` +
    `price=${r.priceRange ? `${r.priceRange.min}-${r.priceRange.max} ${r.priceRange.currency}` : "-"} ` +
    `(${r.durationMs}ms)`
  );
  if (r.error) console.log(`    error: ${r.error}`);
}
