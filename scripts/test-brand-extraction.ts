// ═══════════════════════════════════════════════════════════════════════════
// Cross-industry brand-extraction test harness
// ═══════════════════════════════════════════════════════════════════════════
// Hits a curated corpus of real-world URLs across many verticals, runs
// the new resolver against the live homepage, and reports pass/fail.
//
// Usage:
//   npx tsx scripts/test-brand-extraction.ts
//   npx tsx scripts/test-brand-extraction.ts --verbose      # show all candidates
//   npx tsx scripts/test-brand-extraction.ts --filter zerodha
// ═══════════════════════════════════════════════════════════════════════════

import * as cheerio from "cheerio";
import {
  resolveBrand,
  getRegistrableInfo,
  shouldPromoteToApex,
  titlecase,
  type BrandSignals,
} from "../lib/brand-extractor";

interface TestCase {
  url: string;
  industry: string;
  /** A passing extraction must equal one of these (case-insensitive). */
  expect: string[];
  /** Optional: the product/sub-brand we'd ideally also pull out. */
  expectProduct?: string;
  notes?: string;
}

const CORPUS: TestCase[] = [
  // ─── Fintech / brokerage / banking ────────────────────────────────────
  {
    url: "https://kite.zerodha.com",
    industry: "fintech-brokerage",
    expect: ["Zerodha"],
    expectProduct: "Kite",
    notes: "Original bug report — login app on subdomain, no JSON-LD/og.",
  },
  { url: "https://groww.in", industry: "fintech-brokerage", expect: ["Groww"] },
  { url: "https://www.upstox.com", industry: "fintech-brokerage", expect: ["Upstox"] },
  { url: "https://stripe.com", industry: "fintech-payments", expect: ["Stripe"] },
  { url: "https://dashboard.stripe.com", industry: "fintech-payments", expect: ["Stripe"], expectProduct: "Dashboard" },
  { url: "https://www.paypal.com", industry: "fintech-payments", expect: ["PayPal"] },
  { url: "https://www.hdfcbank.com", industry: "banking", expect: ["HDFC Bank", "HDFC"] },
  { url: "https://www.chase.com", industry: "banking", expect: ["Chase", "JPMorgan Chase"] },

  // ─── E-commerce: Shopify storefronts ──────────────────────────────────
  { url: "https://www.allbirds.com", industry: "ecom-shopify", expect: ["Allbirds"] },
  { url: "https://www.gymshark.com", industry: "ecom-shopify", expect: ["Gymshark"] },
  { url: "https://hiutdenim.co.uk", industry: "ecom-shopify", expect: ["Hiut Denim", "Hiut Denim Co.", "Hiut Denim Co"] },
  { url: "https://kith.com", industry: "ecom-shopify", expect: ["Kith"] },

  // ─── E-commerce: large marketplaces / non-Shopify ─────────────────────
  { url: "https://www.amazon.com", industry: "ecom-marketplace", expect: ["Amazon", "Amazon.com"] },
  { url: "https://www.flipkart.com", industry: "ecom-marketplace", expect: ["Flipkart"] },
  { url: "https://www.target.com", industry: "ecom-marketplace", expect: ["Target"] },

  // ─── SaaS marketing sites ─────────────────────────────────────────────
  { url: "https://www.notion.so", industry: "saas", expect: ["Notion"] },
  { url: "https://linear.app", industry: "saas", expect: ["Linear"] },
  { url: "https://vercel.com", industry: "saas", expect: ["Vercel"] },
  { url: "https://www.figma.com", industry: "saas", expect: ["Figma"] },

  // ─── Media / publishers ───────────────────────────────────────────────
  { url: "https://www.nytimes.com", industry: "publisher", expect: ["The New York Times", "New York Times", "NYTimes"] },
  { url: "https://www.bbc.com", industry: "publisher", expect: ["BBC"] },
  { url: "https://techcrunch.com", industry: "publisher", expect: ["TechCrunch"] },

  // ─── Restaurants / hospitality (often have local schema) ──────────────
  { url: "https://www.mcdonalds.com", industry: "restaurant", expect: ["McDonald's", "McDonalds"] },
  { url: "https://www.starbucks.com", industry: "restaurant", expect: ["Starbucks"] },

  // ─── Telecom ──────────────────────────────────────────────────────────
  { url: "https://www.verizon.com", industry: "telecom", expect: ["Verizon"] },
  { url: "https://www.jio.com", industry: "telecom", expect: ["Jio", "Reliance Jio"] },

  // ─── Edge cases ────────────────────────────────────────────────────────
  {
    url: "https://accounts.google.com",
    industry: "edge-login-page",
    expect: ["Google"],
    notes: "Pure login page on generic subdomain.",
  },
  {
    url: "https://help.shopify.com",
    industry: "edge-help-subdomain",
    expect: ["Shopify"],
    expectProduct: "Help",
  },
];

interface RunResult {
  case: TestCase;
  ok: boolean;
  brand: string;
  product?: string;
  source: string;
  candidates: { source: string; value: string; score: number }[];
  rawTitle: string;
  ogSiteName: string;
  jsonLdOrgName: string;
  apexUsed: boolean;
  apexBrandSeen?: string;
  error?: string;
  ms: number;
}

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

async function fetchHtml(url: string, timeoutMs = 12_000): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    clearTimeout(t);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchJson(url: string): Promise<any | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8_000);
    const res = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    clearTimeout(t);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

interface ScrapedSignals extends BrandSignals {
  manifestHref: string;
}

function scrapeSignals(hostname: string, html: string): ScrapedSignals {
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim();
  const ogTitle = $('meta[property="og:title"]').attr("content")?.trim() || "";
  const ogSiteName = $('meta[property="og:site_name"]').attr("content")?.trim() || "";
  const applicationName = $('meta[name="application-name"]').attr("content")?.trim() || "";
  const twitterSite =
    $('meta[name="twitter:site"]').attr("content")?.trim() ||
    $('meta[property="twitter:site"]').attr("content")?.trim() ||
    "";
  const manifestHref = $('link[rel="manifest"]').attr("href")?.trim() || "";

  let jsonLdOrgName = "";
  let jsonLdWebSiteName = "";
  const jsonLdAliases: string[] = [];
  const jsonLdSameAs: string[] = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    let data: any;
    try {
      data = JSON.parse($(el).html() || "");
    } catch {
      return;
    }
    const queue: any[] = Array.isArray(data) ? [...data] : [data];
    while (queue.length) {
      const node = queue.shift();
      if (!node || typeof node !== "object") continue;
      if (Array.isArray(node["@graph"])) queue.push(...node["@graph"]);
      const type = node["@type"];
      const isOrg =
        type === "Organization" ||
        type === "Brand" ||
        type === "Corporation" ||
        type === "LocalBusiness" ||
        type === "OnlineBusiness" ||
        type === "OnlineStore" ||
        (Array.isArray(type) &&
          type.some((t) =>
            [
              "Organization",
              "Brand",
              "Corporation",
              "LocalBusiness",
              "OnlineBusiness",
              "OnlineStore",
            ].includes(t),
          ));
      const isWebSite =
        type === "WebSite" || (Array.isArray(type) && type.includes("WebSite"));
      if (isOrg) {
        if (!jsonLdOrgName && typeof node.name === "string") jsonLdOrgName = node.name;
        const alts = node.alternateName;
        if (alts) (Array.isArray(alts) ? alts : [alts]).forEach((a: string) => jsonLdAliases.push(a));
        const sameAs = node.sameAs;
        if (sameAs) (Array.isArray(sameAs) ? sameAs : [sameAs]).forEach((s: string) => jsonLdSameAs.push(s));
      }
      if (isWebSite && !jsonLdWebSiteName && typeof node.name === "string") {
        jsonLdWebSiteName = node.name;
      }
    }
  });

  return {
    hostname,
    title,
    ogTitle,
    ogSiteName,
    applicationName,
    twitterSite,
    manifestHref,
    manifestName: "",
    manifestShortName: "",
    jsonLdOrgName,
    jsonLdWebSiteName,
    jsonLdAliases,
    jsonLdSameAs,
  };
}

async function runOne(tc: TestCase): Promise<RunResult> {
  const t0 = Date.now();
  try {
    const u = new URL(tc.url);
    const hostname = u.hostname;
    const info = getRegistrableInfo(hostname);
    const html = await fetchHtml(tc.url);
    // If the subdomain fetch failed AND we'd promote, fall through to
    // apex-only resolution.
    if (!html && info.subdomain && info.subdomain !== "www") {
      const apexOrigin = `https://${info.registrable}`;
      const apexHtml = await fetchHtml(apexOrigin);
      if (apexHtml) {
        const apex = scrapeSignals(info.registrable, apexHtml);
        const resolved = resolveBrand(apex);
        const want = tc.expect.map((s) => s.toLowerCase());
        return {
          case: tc,
          ok: want.includes(resolved.brandName.toLowerCase()),
          brand: resolved.brandName,
          product: titlecase(info.subdomain.split(".")[0]),
          source: `apex-only:${resolved.source}`,
          candidates: resolved.candidates,
          rawTitle: apex.title,
          ogSiteName: apex.ogSiteName,
          jsonLdOrgName: apex.jsonLdOrgName,
          apexUsed: true,
          apexBrandSeen: apex.jsonLdOrgName || apex.ogSiteName || "",
          ms: Date.now() - t0,
        };
      }
    }
    if (!html) {
      return {
        case: tc,
        ok: false,
        brand: "",
        source: "fetch_failed",
        candidates: [],
        rawTitle: "",
        ogSiteName: "",
        jsonLdOrgName: "",
        apexUsed: false,
        error: "fetch failed (timeout / non-2xx / blocked)",
        ms: Date.now() - t0,
      };
    }

    const signals = scrapeSignals(hostname, html);
    if (signals.manifestHref) {
      try {
        const manifestUrl = new URL(signals.manifestHref, `${u.origin}/`).toString();
        const manifest = await fetchJson(manifestUrl);
        if (manifest && typeof manifest === "object") {
          if (typeof manifest.name === "string") signals.manifestName = manifest.name.trim();
          if (typeof manifest.short_name === "string")
            signals.manifestShortName = manifest.short_name.trim();
        }
      } catch {}
    }

    let apexSignals: BrandSignals | undefined;
    let apexBrandSeen: string | undefined;
    if (info.subdomain && shouldPromoteToApex(info.subdomain) && info.registrable) {
      const apexOrigin = `https://${info.registrable}`;
      if (apexOrigin !== u.origin) {
        const apexHtml = await fetchHtml(apexOrigin);
        if (apexHtml) {
          const apex = scrapeSignals(info.registrable, apexHtml);
          if (apex.manifestHref) {
            try {
              const manifestUrl = new URL(
                apex.manifestHref,
                `${apexOrigin}/`,
              ).toString();
              const manifest = await fetchJson(manifestUrl);
              if (manifest && typeof manifest === "object") {
                if (typeof manifest.name === "string") apex.manifestName = manifest.name.trim();
                if (typeof manifest.short_name === "string")
                  apex.manifestShortName = manifest.short_name.trim();
              }
            } catch {}
          }
          apexSignals = apex;
          apexBrandSeen = apex.jsonLdOrgName || apex.ogSiteName || "";
        }
      }
    }

    const resolved = resolveBrand(signals, apexSignals);
    const want = tc.expect.map((s) => s.toLowerCase());
    const ok = want.includes(resolved.brandName.toLowerCase());
    return {
      case: tc,
      ok,
      brand: resolved.brandName,
      product: resolved.productName,
      source: resolved.source,
      candidates: resolved.candidates,
      rawTitle: signals.title,
      ogSiteName: signals.ogSiteName,
      jsonLdOrgName: signals.jsonLdOrgName,
      apexUsed: !!apexSignals,
      apexBrandSeen,
      ms: Date.now() - t0,
    };
  } catch (err) {
    return {
      case: tc,
      ok: false,
      brand: "",
      source: "exception",
      candidates: [],
      rawTitle: "",
      ogSiteName: "",
      jsonLdOrgName: "",
      apexUsed: false,
      error: err instanceof Error ? err.message : String(err),
      ms: Date.now() - t0,
    };
  }
}

async function main() {
  const verbose = process.argv.includes("--verbose");
  const filterIdx = process.argv.indexOf("--filter");
  const filter = filterIdx >= 0 ? process.argv[filterIdx + 1]?.toLowerCase() : null;

  const corpus = filter ? CORPUS.filter((c) => c.url.toLowerCase().includes(filter)) : CORPUS;
  console.log(`\n▸ Running ${corpus.length} test cases (concurrency: 5)\n`);

  // Concurrency limit so we don't hammer everything in parallel.
  const results: RunResult[] = [];
  const queue = [...corpus];
  const workers = Array.from({ length: 5 }, async () => {
    while (queue.length) {
      const tc = queue.shift()!;
      const r = await runOne(tc);
      results.push(r);
      const flag = r.ok ? "✓" : r.error ? "⚠" : "✗";
      const exp = r.case.expect.join(" | ");
      const got = r.brand || "(none)";
      console.log(
        `  ${flag} [${r.case.industry.padEnd(20)}] ${r.case.url.padEnd(38)} → "${got}"${
          r.product ? ` + "${r.product}"` : ""
        }   (want: ${exp})${r.error ? `   ⚠ ${r.error}` : ""}`,
      );
    }
  });
  await Promise.all(workers);

  // Restore corpus order in printed report.
  const byUrl = new Map(results.map((r) => [r.case.url, r]));
  const ordered = corpus.map((c) => byUrl.get(c.url)!).filter(Boolean);

  const passes = ordered.filter((r) => r.ok).length;
  const failures = ordered.filter((r) => !r.ok && !r.error);
  const errors = ordered.filter((r) => r.error);

  console.log("\n" + "═".repeat(80));
  console.log(`RESULTS: ${passes}/${ordered.length} passed  •  ${failures.length} mismatched  •  ${errors.length} fetch-failed`);
  console.log("═".repeat(80));

  if (failures.length) {
    console.log("\n── MISMATCHES ──────────────────────────────────────────────────────");
    for (const r of failures) {
      console.log(`\n  ${r.case.url}`);
      console.log(`    expected:    ${r.case.expect.join(" | ")}`);
      console.log(`    got:         "${r.brand}"   (source: ${r.source})`);
      if (r.product) console.log(`    product:     "${r.product}"`);
      console.log(`    title:       ${JSON.stringify(r.rawTitle).slice(0, 100)}`);
      console.log(`    og:site_name ${JSON.stringify(r.ogSiteName)}`);
      console.log(`    JsonLd Org   ${JSON.stringify(r.jsonLdOrgName)}`);
      if (r.apexUsed) console.log(`    apex used:   ${JSON.stringify(r.apexBrandSeen ?? "")}`);
      console.log(`    top 5 candidates:`);
      for (const c of r.candidates.slice(0, 5)) {
        console.log(`      - [${String(c.score).padStart(3)}] ${c.source.padEnd(30)} "${c.value}"`);
      }
    }
  }

  if (errors.length) {
    console.log("\n── FETCH FAILURES (not extraction failures) ───────────────────────");
    for (const r of errors) console.log(`  ⚠ ${r.case.url}  — ${r.error}`);
  }

  if (verbose) {
    console.log("\n── ALL RESULTS (verbose) ───────────────────────────────────────────");
    for (const r of ordered) {
      console.log(`\n  ${r.ok ? "✓" : "✗"}  ${r.case.url}`);
      console.log(`    brand: "${r.brand}" / source: ${r.source}`);
      console.log(`    candidates:`);
      for (const c of r.candidates.slice(0, 8))
        console.log(`      - [${String(c.score).padStart(3)}] ${c.source.padEnd(30)} "${c.value}"`);
    }
  }

  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
