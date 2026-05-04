import * as cheerio from "cheerio";
import type { CrawledPage, SiteProfile } from "./types";
import {
  resolveBrand,
  getRegistrableInfo,
  shouldPromoteToApex,
  titlecase,
  type BrandSignals,
} from "./brand-extractor";

// ═══════════════════════════════════════════════════════════════════════════
// SHOPIFY AEO CRAWLER
// ═══════════════════════════════════════════════════════════════════════════
//
// Optimized for Shopify stores. Extracts structured data:
//   1. BRAND IDENTITY  — name, aliases, sub-brands, tagline, about
//   2. CATEGORIES      — product types + collection names
//   3. TOP PRODUCTS    — featured products (name + price)
//   4. CATALOG STATS   — total count, price range, vendor breakdown
//
// Strategy:
//   • 1 API call to /products.json gets categories + vendors + prices
//   • If API blocked → scrape product pages from sitemap
//   • Sitemap gives total product count
//   • Homepage + about page give brand narrative
//
// ═══════════════════════════════════════════════════════════════════════════

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ProductSummary {
  name: string;
  handle: string;
  url: string;
  brand?: string;
  price?: string;
  priceCurrency?: string;
  category?: string;
  image?: string;
}

export interface CollectionInfo {
  name: string;
  handle: string;
  url: string;
  description?: string;
}

export interface AEOProfile {
  url: string;
  domain: string;
  brandName: string;
  brandAliases: string[];
  tagline?: string;
  description: string;
  aboutContent?: string;

  productTypes: string[];
  collections: CollectionInfo[];
  subBrands: string[];

  totalProductCount: number;
  priceRange: { min: number; max: number; currency: string } | null;

  topProducts: ProductSummary[];

  isShopify: boolean;
  /**
   * Detected platform — drives which PlatformAdapter handles remediations.
   * Today the crawler is Shopify-only; other platforms fall through to
   * "unknown" and will get the strategy-only adapter until their adapters
   * ship.
   */
  platform: "shopify" | "woocommerce" | "custom" | "unknown";
  crawledAt: string;
}

export type CrawlFailureReason =
  | "not_shopify"
  | "sitemap_empty"
  | "api_blocked_and_no_sitemap"
  | "fetch_failed"
  | "bot_blocked";

export type CrawlResult =
  | { ok: true; profile: AEOProfile }
  | { ok: false; reason: CrawlFailureReason; partial?: Partial<AEOProfile> };

// ─── Shopify detection ──────────────────────────────────────────────────────

/**
 * Strong Shopify detection — requires at least one definitive signal.
 * Drops the weak `cdn.shopify.com` substring match which false-positives on
 * non-Shopify sites that reference Shopify assets for analytics/CDN.
 */
export async function detectShopify(url: string): Promise<boolean> {
  try {
    const res = await fetch_(url);
    if (res) {
      const body = res.body;
      const lower = body.toLowerCase();
      // Strong signals in HTML
      if (lower.includes("myshopify.com")) return true;
      if (/window\.Shopify\b|Shopify\.shop\s*=|Shopify\.theme\s*=/.test(body)) return true;
      if (lower.includes("shopify.com/s/")) return true;
    }
  } catch {}

  try {
    const res = await fetch_(`${new URL(url).origin}/sitemap.xml`);
    if (res && /sitemap[_/]products/i.test(res.body)) return true;
  } catch {}

  // /products.json returning a valid array is a definitive Shopify signal.
  try {
    const origin = new URL(url).origin;
    const res = await fetch_(`${origin}/products.json?limit=1`, true);
    if (res) {
      const data = JSON.parse(res.body);
      if (Array.isArray(data?.products)) return true;
    }
  } catch {}

  return false;
}

// ─── Sitemap ────────────────────────────────────────────────────────────────

type SitemapType = "products" | "collections" | "pages" | "blogs";

/**
 * Classify a URL by its path segment. Used for flat `<urlset>` sitemaps
 * that bundle all resources into a single file.
 */
function classifyUrl(url: string): SitemapType | null {
  if (/\/products\//.test(url)) return "products";
  if (/\/collections\//.test(url)) return "collections";
  if (/\/blogs\//.test(url)) return "blogs";
  if (/\/pages\//.test(url)) return "pages";
  return null;
}

async function parseSitemapIndex(origin: string): Promise<Array<{ type: SitemapType; url: string }>> {
  const children: Array<{ type: SitemapType; url: string }> = [];
  const sitemapUrl = `${origin}/sitemap.xml`;
  const res = await fetch_(sitemapUrl);
  if (!res) return children;

  const $ = cheerio.load(res.body, { xml: true });

  // Classic Shopify: <sitemapindex> with child <sitemap> entries pointing to
  // per-type sitemaps. Handles both `sitemap_products_1` (underscore, classic)
  // and `sitemap/products/1` (slash, Hydrogen).
  const indexEntries = $("sitemap > loc");
  if (indexEntries.length > 0) {
    indexEntries.each((_, el) => {
      const loc = $(el).text().trim();
      let type: SitemapType | null = null;
      if (/sitemap[_/]products/i.test(loc)) type = "products";
      else if (/sitemap[_/]collections/i.test(loc)) type = "collections";
      else if (/sitemap[_/]pages/i.test(loc)) type = "pages";
      else if (/sitemap[_/]blogs/i.test(loc)) type = "blogs";
      if (type) children.push({ type, url: loc });
    });
    return children;
  }

  // Flat <urlset> (e.g. Bombas, Next.js storefronts) — one big sitemap with
  // all URLs inline. Synthesize one entry per type present so downstream code
  // can fetch the same file and filter by path.
  const flatUrls = $("url > loc");
  if (flatUrls.length > 0) {
    const typesSeen = new Set<SitemapType>();
    flatUrls.each((_, el) => {
      const t = classifyUrl($(el).text().trim());
      if (t) typesSeen.add(t);
    });
    for (const type of typesSeen) {
      children.push({ type, url: sitemapUrl });
    }
  }

  return children;
}

async function fetchSitemapUrls(
  sitemapUrl: string,
  limit?: number,
  pathFilter?: SitemapType
): Promise<string[]> {
  const urls: string[] = [];
  const res = await fetch_(sitemapUrl);
  if (!res) return urls;
  const $ = cheerio.load(res.body, { xml: true });
  $("url > loc").each((_, el) => {
    if (limit && urls.length >= limit) return false;
    const loc = $(el).text().trim();
    if (pathFilter && classifyUrl(loc) !== pathFilter) return;
    urls.push(loc);
  });
  return urls;
}

async function countSitemapUrls(sitemapUrl: string, pathFilter?: SitemapType): Promise<number> {
  const res = await fetch_(sitemapUrl);
  if (!res) return 0;
  const $ = cheerio.load(res.body, { xml: true });
  if (!pathFilter) return $("url > loc").length;
  let n = 0;
  $("url > loc").each((_, el) => {
    if (classifyUrl($(el).text().trim()) === pathFilter) n++;
  });
  return n;
}

// ─── JSON API ───────────────────────────────────────────────────────────────

async function fetchProductsJson(origin: string, page = 1, limit = 250): Promise<any[] | null> {
  const res = await fetch_(`${origin}/products.json?limit=${limit}&page=${page}`, true);
  if (!res) return null;
  try {
    const data = JSON.parse(res.body);
    if (Array.isArray(data.products) && data.products.length > 0) return data.products;
  } catch {}
  return null;
}

async function fetchCollectionsJson(origin: string): Promise<CollectionInfo[]> {
  const res = await fetch_(`${origin}/collections.json`, true);
  if (!res) return [];
  try {
    const data = JSON.parse(res.body);
    return (data.collections || []).map((c: any) => ({
      name: c.title,
      handle: c.handle,
      url: `${origin}/collections/${c.handle}`,
      description: c.body_html ? stripHtml(c.body_html).slice(0, 200) : undefined,
    }));
  } catch {}
  return [];
}

// ─── HTML scrapers ──────────────────────────────────────────────────────────

async function scrapeHomepage(origin: string) {
  const res = await fetch_(origin);
  if (!res) return null;

  const $ = cheerio.load(res.body);
  const title = $("title").text().trim();
  const description =
    $('meta[name="description"]').attr("content") ||
    $('meta[property="og:description"]').attr("content") || "";
  const ogSiteName = $('meta[property="og:site_name"]').attr("content")?.trim() || "";
  const applicationName = $('meta[name="application-name"]').attr("content")?.trim() || "";
  const ogTitle = $('meta[property="og:title"]').attr("content")?.trim() || "";
  const twitterSite =
    $('meta[name="twitter:site"]').attr("content")?.trim() ||
    $('meta[property="twitter:site"]').attr("content")?.trim() ||
    "";
  const manifestHref =
    $('link[rel="manifest"]').attr("href")?.trim() || "";

  let jsonLdOrgName = "";
  let jsonLdOrgDescription = "";
  let jsonLdWebSiteName = "";
  const jsonLdAliases: string[] = [];
  const jsonLdSameAs: string[] = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).html() || "");
      for (const item of flatJsonLd(data)) {
        const type = item["@type"];
        // Accept the full organization-like hierarchy.
        const isOrg =
          type === "Organization" ||
          type === "Brand" ||
          type === "Corporation" ||
          type === "LocalBusiness" ||
          type === "OnlineBusiness" ||
          type === "OnlineStore";
        const isWebSite = type === "WebSite";
        if (!isOrg && !isWebSite) continue;
        if (isOrg) {
          if (!jsonLdOrgName && typeof item.name === "string") jsonLdOrgName = item.name;
          if (!jsonLdOrgDescription && typeof item.description === "string") {
            jsonLdOrgDescription = item.description;
          }
          const alts = item.alternateName;
          if (alts) (Array.isArray(alts) ? alts : [alts]).forEach((a: string) => jsonLdAliases.push(a));
          const sameAs = item.sameAs;
          if (sameAs) (Array.isArray(sameAs) ? sameAs : [sameAs]).forEach((s: string) => jsonLdSameAs.push(s));
        }
        if (isWebSite && !jsonLdWebSiteName && typeof item.name === "string") {
          jsonLdWebSiteName = item.name;
        }
      }
    } catch {}
  });

  // Extract currency from Shopify's global JS object or meta tags
  let currency = "";
  // Method 1: Shopify embeds currency in script tags
  const bodyHtml = res.body;
  const currencyMatch = bodyHtml.match(/"currency"\s*:\s*"([A-Z]{3})"/);
  if (currencyMatch) currency = currencyMatch[1];
  // Method 2: og:price:currency from any product link on homepage
  if (!currency) {
    const ogCurrency = $('meta[property="og:price:currency"]').attr("content")
      || $('meta[property="product:price:currency"]').attr("content");
    if (ogCurrency) currency = ogCurrency;
  }
  // Method 3: Look for common currency symbols in prices on the page
  if (!currency) {
    const priceText = $("body").text();
    if (/₹|INR/.test(priceText)) currency = "INR";
    else if (/£|GBP/.test(priceText)) currency = "GBP";
    else if (/€|EUR/.test(priceText)) currency = "EUR";
    else if (/¥|JPY/.test(priceText)) currency = "JPY";
    else if (/CA\$|CAD/.test(priceText)) currency = "CAD";
    else if (/A\$|AUD/.test(priceText)) currency = "AUD";
  }

  // Extract navigation menu links — these are the customer-facing collections
  const navCollectionHandles = new Set<string>();
  $("nav a, header a, [role='navigation'] a").each((_, el) => {
    const href = $(el).attr("href") || "";
    const match = href.match(/\/collections\/([^/?#]+)/);
    if (match) navCollectionHandles.add(match[1]);
  });

  return {
    title, description, ogSiteName, applicationName, ogTitle,
    twitterSite, manifestHref,
    jsonLdOrgName, jsonLdOrgDescription, jsonLdWebSiteName,
    jsonLdAliases, jsonLdSameAs,
    currency,
    navCollectionHandles: [...navCollectionHandles],
  };
}

// ─── Manifest discovery ────────────────────────────────────────────────────

interface ManifestInfo {
  name: string;
  shortName: string;
}

/**
 * Fetch and parse a Web App Manifest. Catches all errors — manifest is
 * optional and we never want a missing/malformed file to break the crawl.
 */
async function fetchManifest(
  origin: string,
  manifestHref: string,
): Promise<ManifestInfo> {
  if (!manifestHref) return { name: "", shortName: "" };
  let manifestUrl: string;
  try {
    manifestUrl = new URL(manifestHref, origin).toString();
  } catch {
    return { name: "", shortName: "" };
  }
  const res = await fetch_(manifestUrl, true);
  if (!res) return { name: "", shortName: "" };
  try {
    const data = JSON.parse(res.body);
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const shortName =
      typeof data.short_name === "string" ? data.short_name.trim() : "";
    return { name, shortName };
  } catch {
    return { name: "", shortName: "" };
  }
}

// ─── Brand-signal aggregation ──────────────────────────────────────────────

type HomepageScrape = NonNullable<Awaited<ReturnType<typeof scrapeHomepage>>>;

/**
 * Build the BrandSignals bag the resolver expects from a homepage scrape +
 * manifest. Pure aggregation — no I/O.
 */
function buildBrandSignals(
  hostname: string,
  hp: HomepageScrape,
  manifest: ManifestInfo,
): BrandSignals {
  return {
    hostname,
    title: hp.title || "",
    ogTitle: hp.ogTitle || "",
    ogSiteName: hp.ogSiteName || "",
    applicationName: hp.applicationName || "",
    twitterSite: hp.twitterSite || "",
    manifestName: manifest.name,
    manifestShortName: manifest.shortName,
    jsonLdOrgName: hp.jsonLdOrgName || "",
    jsonLdWebSiteName: hp.jsonLdWebSiteName || "",
    jsonLdAliases: hp.jsonLdAliases || [],
    jsonLdSameAs: hp.jsonLdSameAs || [],
  };
}

/**
 * Full brand-identity extraction for a homepage. Optionally promotes to
 * the apex domain when the input URL is on a generic subdomain (login.,
 * dashboard., kite., …) — that's how we recover "Zerodha" from
 * https://kite.zerodha.com.
 *
 * Returns the resolved brand plus the raw signals for downstream use.
 */
async function extractBrandIdentity(origin: string, hostname: string): Promise<{
  brandName: string;
  productName?: string;
  aliases: string[];
  source: string;
  hp: HomepageScrape | null;
  manifest: ManifestInfo;
}> {
  const hp = await scrapeHomepage(origin);
  const manifest = hp ? await fetchManifest(origin, hp.manifestHref) : { name: "", shortName: "" };

  // Subdomain promotion — fetch the apex when we're on a generic subdomain.
  // Also serves as the recovery path when the subdomain page itself was
  // blocked/empty (e.g. help.shopify.com WAFs us out → use shopify.com).
  const info = getRegistrableInfo(hostname);
  let apexSignals: BrandSignals | undefined;
  const subdomainGeneric = info.subdomain && shouldPromoteToApex(info.subdomain);
  const wantApex = subdomainGeneric || (!hp && !!info.subdomain && info.subdomain !== "www");
  if (wantApex && info.registrable) {
    const apexOrigin = `https://${info.registrable}`;
    if (apexOrigin !== origin) {
      try {
        const apexHp = await scrapeHomepage(apexOrigin);
        if (apexHp) {
          const apexManifest = await fetchManifest(apexOrigin, apexHp.manifestHref);
          apexSignals = buildBrandSignals(info.registrable, apexHp, apexManifest);
        }
      } catch {
        // Apex also unreachable — fall back to registrable label.
      }
    }
  }

  if (!hp) {
    // Subdomain page unreachable. If we successfully fetched the apex,
    // resolve from apex signals alone — that recovers "Shopify" from
    // a blocked help.shopify.com.
    if (apexSignals) {
      const resolved = resolveBrand(apexSignals);
      return {
        brandName: resolved.brandName,
        productName: titlecase(info.subdomain.split(".")[0]) || undefined,
        aliases: resolved.aliases,
        source: `apex-only:${resolved.source}`,
        hp: null,
        manifest,
      };
    }
    return {
      brandName: titlecase(info.domainLabel) || hostname,
      aliases: [],
      source: "registrableFallback",
      hp: null,
      manifest,
    };
  }

  const signals = buildBrandSignals(hostname, hp, manifest);
  const resolved = resolveBrand(signals, apexSignals);
  return {
    brandName: resolved.brandName,
    productName: resolved.productName,
    aliases: resolved.aliases,
    source: resolved.source,
    hp,
    manifest,
  };
}

async function scrapePageText(url: string): Promise<string | null> {
  const res = await fetch_(url);
  if (!res) return null;

  const $ = cheerio.load(res.body);
  $("script, style, noscript, iframe, svg, img, video, audio, nav, footer, header").remove();
  $('[role="navigation"], [role="banner"], [role="contentinfo"]').remove();

  let text = ($("main").text() || $("article").text() || $("body").text())
    .replace(/\s+/g, " ").trim();

  // Strip UI placeholder cruft that frameworks leak into the DOM.
  // "Loading Loading Loading..." repeats and naked price skeletons are not
  // brand content.
  text = text.replace(/(\bLoading\b\s*){2,}/gi, " ");
  text = text.replace(/(?:[£$€¥]\s*\d+(?:\.\d{2})?\s*){3,}/g, " ");
  text = text.replace(/\s+/g, " ").trim();

  return text.length >= 150 ? text : null;
}

async function scrapeProduct(url: string): Promise<ProductSummary | null> {
  const res = await fetch_(url);
  if (!res) return null;

  const $ = cheerio.load(res.body);
  const handle = extractHandle(url, "products") || "";

  // 1. JSON-LD Product
  let product: ProductSummary | null = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (product) return;
    try {
      const data = JSON.parse($(el).html() || "");
      for (const node of flatJsonLd(data)) {
        if (node["@type"] !== "Product" && node["@type"] !== "ProductGroup") continue;

        const offers = node.offers;
        let price: string | undefined;
        let currency: string | undefined;
        if (offers && !Array.isArray(offers)) {
          price = offers.price?.toString();
          currency = offers.priceCurrency;
        } else if (Array.isArray(offers) && offers[0]) {
          price = offers[0].price?.toString();
          currency = offers[0].priceCurrency;
        }

        product = {
          handle, url,
          name: decode(node.name || ""),
          brand: typeof node.brand === "object" ? node.brand?.name : (typeof node.brand === "string" ? node.brand : undefined),
          price, priceCurrency: currency,
          category: typeof node.category === "string" ? node.category : undefined,
          image: Array.isArray(node.image) ? node.image[0] : (typeof node.image === "string" ? node.image : undefined),
        };
        return false;
      }
    } catch {}
  });
  if (product) return product;

  // 2. OG meta
  const ogTitle = $('meta[property="og:title"]').attr("content");
  if (ogTitle) {
    return {
      handle, url, name: ogTitle,
      brand: $('meta[property="product:brand"]').attr("content") || undefined,
      price: $('meta[property="product:price:amount"]').attr("content")?.replace(/,/g, "") || undefined,
      priceCurrency: $('meta[property="product:price:currency"]').attr("content") || undefined,
      image: $('meta[property="og:image"]').attr("content") || undefined,
    };
  }

  // 3. H1
  const h1 = $("h1").first().text().trim();
  return h1.length > 3 ? { handle, url, name: h1 } : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN CRAWL
// ═══════════════════════════════════════════════════════════════════════════

export async function crawlShopifyForAEO(
  startUrl: string,
  options: { topProductCount?: number; maxCollections?: number; concurrency?: number } = {},
  onProgress?: (msg: string) => void
): Promise<CrawlResult> {
  const { topProductCount = 10, maxCollections = 30, concurrency = 5 } = options;
  const origin = new URL(startUrl).origin;
  const hostname = new URL(origin).hostname;
  const log = (m: string) => { console.log(`[aeo] ${m}`); onProgress?.(m); };

  // ═══ 0. SHOPIFY DETECTION ═══
  // Fail loudly on non-Shopify sites so callers don't feed empty garbage
  // into the question generator.
  log("0/5 Detecting platform...");
  const isShopify = await detectShopify(startUrl);
  if (!isShopify) {
    log("  → Not a Shopify store — aborting crawl");
    return {
      ok: false,
      reason: "not_shopify",
      partial: {
        url: origin,
        domain: hostname.replace(/^www\./, ""),
        isShopify: false,
        platform: "unknown",
        crawledAt: new Date().toISOString(),
      },
    };
  }
  log("  → Shopify confirmed");

  // ═══ 1. BRAND IDENTITY ═══
  log("1/5 Brand identity...");
  const identity = await extractBrandIdentity(origin, hostname);
  const hp = identity.hp;
  const brandAliases: string[] = [...identity.aliases];
  const brandName = identity.brandName;
  if (hp?.jsonLdOrgName && hp.jsonLdAliases.length > 0) {
    brandAliases.push(...hp.jsonLdAliases);
  }
  if (hp) brandAliases.push(...extractTitleAliases(hp.title, brandName));
  const detectedCurrency = hp?.currency || "";
  const navCollectionHandles = new Set(hp?.navCollectionHandles || []);
  log(`  → "${brandName}" (source: ${identity.source})`);

  // ═══ 2. SITEMAP (catalog size) ═══
  log("2/5 Sitemap structure...");
  const sitemaps = await parseSitemapIndex(origin);
  const productSitemaps = sitemaps.filter(s => s.type === "products");
  const collectionSitemaps = sitemaps.filter(s => s.type === "collections");
  const pageSitemaps = sitemaps.filter(s => s.type === "pages");
  // Detect flat-urlset mode — all sitemap entries share the same URL.
  const isFlatSitemap =
    sitemaps.length > 1 &&
    new Set(sitemaps.map((s) => s.url)).size === 1;

  let totalProductCount = 0;
  if (productSitemaps.length > 0) {
    // Measured count — sum actual URL entries across all product sitemaps.
    // For flat-urlset sites, the single file is shared; only count it once.
    const uniqueUrls = [...new Set(productSitemaps.map((s) => s.url))];
    const counts = await Promise.all(
      uniqueUrls.map((u) => countSitemapUrls(u, "products"))
    );
    totalProductCount = counts.reduce((a, b) => a + b, 0);
  }
  log(`  → ${totalProductCount} products across ${productSitemaps.length} sitemap(s)${isFlatSitemap ? " (flat)" : ""}`);

  // ═══ 3. CATALOG DATA ═══
  log("3/5 Catalog data (categories, vendors, prices)...");
  let productTypes: string[] = [];
  let subBrands: string[] = [];
  let priceRange: AEOProfile["priceRange"] = null;
  let topProducts: ProductSummary[] = [];

  const apiProducts = await fetchProductsJson(origin);

  if (apiProducts) {
    log(`  API open — ${apiProducts.length} products`);
    const typeSet = new Set<string>();
    const vendorSet = new Set<string>();
    const prices: number[] = [];

    for (const p of apiProducts) {
      if (p.product_type?.trim()) typeSet.add(p.product_type.trim());
      if (p.vendor?.trim()) vendorSet.add(p.vendor.trim());
      for (const v of p.variants || []) {
        const pr = parseFloat(v.price);
        if (!isNaN(pr) && pr > 0) prices.push(pr);
      }
    }

    productTypes = [...typeSet].sort();
    subBrands = [...vendorSet].sort();
    if (prices.length > 0) {
      priceRange = { min: Math.min(...prices), max: Math.max(...prices), currency: detectedCurrency || "USD" };
    }

    topProducts = apiProducts.slice(0, topProductCount).map(p => ({
      handle: p.handle,
      name: p.title,
      url: `${origin}/products/${p.handle}`,
      brand: p.vendor || undefined,
      price: p.variants?.[0]?.price || undefined,
      category: p.product_type || undefined,
      image: p.image?.src || undefined,
    }));

    // If catalog is huge, fetch page 2 to catch more types
    if (apiProducts.length === 250) {
      const page2 = await fetchProductsJson(origin, 2);
      if (page2) {
        for (const p of page2) {
          if (p.product_type?.trim()) typeSet.add(p.product_type.trim());
          if (p.vendor?.trim()) vendorSet.add(p.vendor.trim());
        }
        productTypes = [...typeSet].sort();
        subBrands = [...vendorSet].sort();
      }
    }
  } else {
    log("  API blocked — scraping top products from HTML...");
    if (productSitemaps.length > 0) {
      const urls = (await fetchSitemapUrls(
        productSitemaps[0].url,
        (topProductCount + 5) * (isFlatSitemap ? 20 : 1),
        isFlatSitemap ? "products" : undefined
      ))
        .filter((u) => u.includes("/products/"))
        .slice(0, topProductCount);

      for (let i = 0; i < urls.length; i += concurrency) {
        const batch = urls.slice(i, i + concurrency);
        const results = await Promise.allSettled(batch.map(scrapeProduct));
        for (const r of results) {
          if (r.status === "fulfilled" && r.value) {
            topProducts.push(r.value);
            if (r.value.category) productTypes.push(r.value.category);
            if (r.value.brand) subBrands.push(r.value.brand);
            const p = parseFloat(r.value.price || "");
            if (!isNaN(p) && p > 0) {
              if (!priceRange) priceRange = { min: p, max: p, currency: r.value.priceCurrency || detectedCurrency || "USD" };
              else { priceRange.min = Math.min(priceRange.min, p); priceRange.max = Math.max(priceRange.max, p); }
            }
          }
        }
      }
      productTypes = [...new Set(productTypes)].sort();
      subBrands = [...new Set(subBrands)].sort();
    }
    log(`  Scraped ${topProducts.length} products`);
  }

  // Normalize + sanitize before downstream use.
  productTypes = normalizeProductTypes(productTypes);
  subBrands = sanitizeVendorList(subBrands, brandName);
  topProducts = cleanProductList(topProducts);

  log(`  Types: ${productTypes.join(", ") || "none"}`);
  log(`  Vendors: ${subBrands.join(", ") || "none"}`);

  // Vendors that aren't the brand itself become brand-aliases.
  for (const v of subBrands) {
    if (v.toLowerCase() !== brandName.toLowerCase()) brandAliases.push(v);
  }

  // ═══ 4. COLLECTIONS ═══
  log("4/5 Collections...");
  let allCollections = await fetchCollectionsJson(origin);

  if (allCollections.length === 0 && collectionSitemaps.length > 0) {
    log("  API blocked — scraping collection pages...");
    const collUrls = await fetchSitemapUrls(
      collectionSitemaps[0].url,
      maxCollections * 2,
      isFlatSitemap ? "collections" : undefined
    );

    for (let i = 0; i < collUrls.length; i += concurrency) {
      const batch = collUrls.slice(i, i + concurrency);
      const results = await Promise.allSettled(
        batch.map(async (url) => {
          const r = await fetch_(url);
          if (!r) return null;
          const $ = cheerio.load(r.body);
          const title = $("title").text().trim().split(/[|\-–—]/)[0].trim();
          const handle = extractHandle(url, "collections") || "";
          const desc = $('meta[name="description"]').attr("content")?.slice(0, 200) || undefined;
          return { name: title || handle, handle, url, description: desc } as CollectionInfo;
        })
      );
      for (const r of results) {
        if (r.status === "fulfilled" && r.value) allCollections.push(r.value);
      }
    }
  }

  // Filter collections: prioritize nav-linked ones, then filter out junk
  let collections: CollectionInfo[];

  if (navCollectionHandles.size > 0) {
    // Prefer collections that appear in the site's navigation menu
    const navCollections = allCollections.filter(c => navCollectionHandles.has(c.handle));
    const otherCollections = allCollections.filter(c => !navCollectionHandles.has(c.handle));
    collections = [...navCollections, ...filterJunkCollections(otherCollections)];
    log(`  → ${navCollections.length} from nav menu, ${collections.length - navCollections.length} additional`);
  } else {
    collections = filterJunkCollections(allCollections);
  }

  collections = collections.slice(0, maxCollections);
  log(`  → ${collections.length} collections (filtered from ${allCollections.length} total)`);

  // ═══ 5. ABOUT PAGE ═══
  log("5/5 About page...");
  let aboutContent: string | undefined;
  if (pageSitemaps.length > 0) {
    const pageUrls = await fetchSitemapUrls(
      pageSitemaps[0].url,
      undefined,
      isFlatSitemap ? "pages" : undefined
    );
    const aboutUrl = pickAboutUrl(pageUrls);
    if (aboutUrl) {
      const text = await scrapePageText(aboutUrl);
      if (text) aboutContent = text.slice(0, 3000);
      log(`  → Found: ${aboutUrl}`);
    } else {
      log("  → No about page found");
    }
  }

  // ═══ BUILD PROFILE ═══
  // Final alias sanity — apply blacklist + case-variant dedup to the full
  // alias list (merges jsonLdAliases + vendor-derived aliases).
  const cleanedAliases = sanitizeVendorList(brandAliases, brandName).filter(
    (a) => a.length >= 2
  );

  const profile: AEOProfile = {
    url: origin,
    domain: hostname.replace(/^www\./, ""),
    brandName,
    brandAliases: cleanedAliases,
    tagline: hp?.description || undefined,
    description: hp?.description || "",
    aboutContent,
    productTypes,
    collections,
    subBrands,
    totalProductCount,
    priceRange,
    topProducts,
    isShopify: true,
    platform: "shopify",
    crawledAt: new Date().toISOString(),
  };

  log(`\n✓ Done — ${brandName}: ${productTypes.length} types, ${collections.length} collections, ${totalProductCount} products`);

  // Log full profile to file for review
  try {
    const { writeFileSync, mkdirSync } = await import("fs");
    const { join } = await import("path");
    const logDir = join(process.cwd(), "logs");
    try { mkdirSync(logDir, { recursive: true }); } catch {}
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `crawl-${profile.domain}-${ts}.json`;
    writeFileSync(
      join(logDir, filename),
      JSON.stringify(profile, null, 2)
    );
    log(`  📄 Log saved: logs/${filename}`);
  } catch (err) {
    console.warn("[aeo] Failed to write crawl log:", err);
  }

  // If the crawl produced no usable catalog data, fail with a specific reason
  // so the caller can surface it rather than silently passing an empty profile
  // into the question generator.
  if (productTypes.length === 0 && collections.length === 0 && totalProductCount === 0) {
    const reason: CrawlFailureReason =
      sitemaps.length === 0 ? "api_blocked_and_no_sitemap" : "sitemap_empty";
    return { ok: false, reason, partial: profile };
  }

  return { ok: true, profile };
}

// ═══════════════════════════════════════════════════════════════════════════
// BACKWARD COMPATIBILITY — adapters for existing code
// ═══════════════════════════════════════════════════════════════════════════
// The existing codebase imports crawlSite, buildSiteProfile, detectBrandAliases.
// These adapters convert AEOProfile to the old SiteProfile format so everything
// keeps working while we migrate.

// ─── Collection quality filter ──────────────────────────────────────────────

/**
 * Filter out junk/internal Shopify collections that aren't customer-facing.
 * Removes: admin collections, influencer pages, sale tags, internal groupings.
 */
function filterJunkCollections(collections: CollectionInfo[]): CollectionInfo[] {
  const JUNK_PATTERNS = [
    /^all\s+products/i,              // "All Products"
    /^\d+\s+products/i,              // "75 PRODUCTS 15-8"
    /\bsale\b/i,                     // "FREEDOM SALE"
    /\binfluencer\b/i,
    /\bai\s+(hero|image|shoot)/i,
    /\bprotective\s+mask/i,
    /\babove\s+\d+\s+mrp/i,
    /\bgift\s*card/i,
    /\bfilter[\s-]/i,
    /^[a-z][\s-]/i,                  // stray single-letter prefixes
    /^#/,                            // "#bratgirl"
    /\d+\s*%\s*off/i,                // "50% OFF CYBER SPECIALS"
    /\b(cyber|black\s*friday|birthday|clearance|outlet|promo|msrp)\b/i,
    /\btier\s*\d/i,
    /^\s*[#(]?\s*(feed|loop|subscription)\b/i,
    /-\s*(loop|shop\s*now|outlet|promo)\s*$/i,
  ];

  // Parenthetical markers like "(Feed) Socks" in short names are always internal.
  const looksLikeParentheticalShort = (name: string) =>
    name.length < 25 && /\([^)]*\)/.test(name);

  const MAX_NAME_LENGTH = 60;

  // Filter internal-tag collections: pure numeric, date-like, leading-dash,
  // or single-word under 3 chars. These are admin filter tags, not
  // customer-facing categories.
  const isInternalTag = (name: string) => {
    if (name.length < 3) return true;
    if (/^-/.test(name)) return true;                        // "-elastane"
    if (/^\d+$/.test(name.trim())) return true;              // "10", "1"
    if (/^\d+-\d+$/.test(name.trim())) return true;          // "11-12"
    if (/^\d{1,2}-(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/i.test(name.trim())) return true;
    return false;
  };

  const filtered = collections.filter((c) => {
    if (c.name.length > MAX_NAME_LENGTH) return false;
    if (JUNK_PATTERNS.some((p) => p.test(c.name))) return false;
    if (looksLikeParentheticalShort(c.name)) return false;
    if (isInternalTag(c.name)) return false;
    if (/^\d+$/.test(c.handle)) return false;
    return true;
  });

  // Dedupe by normalized lowercase name (keeps first occurrence).
  const seen = new Set<string>();
  return filtered.filter((c) => {
    const key = c.name.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ─── Data-quality helpers ───────────────────────────────────────────────────

/**
 * Normalize a product-type list: trim, title-case to merge case variants,
 * drop non-category labels, dedupe.
 */
function normalizeProductTypes(types: unknown[]): string[] {
  const DROP = /^(bundle|bundles|gift\s*cards?|gift\s*subscription|digital\s*gift.*|other|custom|subscription|merchandise|promotional\s*items|books|pack|gift|cuisine)$/i;
  const seen = new Map<string, string>();
  for (const raw of types) {
    if (typeof raw !== "string") continue;
    // Strip trailing " Bundle" suffix — "Socks Bundle" → "Socks".
    const stripped = raw.replace(/\s+Bundle(s)?$/i, "").replace(/\s+/g, " ").trim();
    if (!stripped) continue;
    if (DROP.test(stripped)) continue;
    // Title-case but preserve apostrophes inside words (Men's, Kid's).
    const titled = stripped
      .toLowerCase()
      .replace(/(^|\s|-)([a-z])/g, (_, pre, c) => pre + c.toUpperCase());
    const key = titled.toLowerCase();
    if (!seen.has(key)) seen.set(key, titled);
  }
  return [...seen.values()].sort();
}

/** Third-party platforms and generic vendor strings that are never real sub-brands. */
const VENDOR_BLACKLIST = new Set([
  "recurate",
  "trove",
  "loop",
  "yotpo",
  "shopify",
  "shopify payments",
  "gorgias",
  "klaviyo",
  "custom",
  "gift card",
  "gift cards",
  "default",
  "unknown",
]);

function sanitizeVendorList(vendors: unknown[], brandName: string): string[] {
  // Normalize brand name for dedup — strip spaces + lowercase so
  // "Steve Madden" and "SteveMadden" collapse.
  const normKey = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const brandKey = normKey(brandName);

  // Collapse case/space variants — choose canonical by frequency, breaking
  // ties in favor of the variant with mixed case and whitespace (readable).
  const freq = new Map<string, Map<string, number>>();
  for (const raw of vendors) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (VENDOR_BLACKLIST.has(lower)) continue;
    const key = normKey(trimmed);
    if (!freq.has(key)) freq.set(key, new Map());
    const inner = freq.get(key)!;
    inner.set(trimmed, (inner.get(trimmed) || 0) + 1);
  }
  const canonical: string[] = [];
  for (const [key, variants] of freq) {
    if (key === brandKey) continue;
    let best = "";
    let bestScore = -1;
    for (const [variant, count] of variants) {
      const isAllCaps = variant === variant.toUpperCase() && /[A-Z]/.test(variant);
      const hasSpace = /\s/.test(variant);
      const score = count * 3 + (isAllCaps ? 0 : 2) + (hasSpace ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = variant;
      }
    }
    if (best) canonical.push(best);
  }
  return canonical.sort();
}

/** Drop SKU-style names and gift cards from a product list. */
function cleanProductList(products: ProductSummary[]): ProductSummary[] {
  const seenHandles = new Set<string>();
  return products.filter((p) => {
    if (!p.name) return false;
    if (p.handle && seenHandles.has(p.handle)) return false;
    if (p.handle === "gift-card" || /gift\s*card/i.test(p.name)) return false;
    // Drop short single-token SKU codes like "ABC123" or "SM-45".
    // Keep real all-caps product names ("VALA QUILTED FLAP SHOULDER BAG")
    // since those still describe the product usefully.
    const words = p.name.trim().split(/\s+/);
    if (words.length === 1 && /^[A-Z0-9\-_.]{3,12}$/.test(p.name.trim())) {
      return false;
    }
    if (p.handle) seenHandles.add(p.handle);
    return true;
  });
}

/**
 * Score an about-page candidate URL. Higher = more likely to be the real
 * brand-story page. Negative means disqualified.
 */
function scoreAboutCandidate(url: string): number {
  let path: string;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {
    return -1;
  }

  // Exact slugs — English and French.
  const EXACT = [
    "/about",
    "/about-us",
    "/aboutus",
    "/our-story",
    "/story",
    "/mission",
    "/who-we-are",
    "/our-brand",
    "/pages/about",
    "/pages/about-us",
    "/pages/our-story",
    "/pages/story",
    "/pages/mission",
    "/pages/who-we-are",
    "/pages/our-brand",
    "/pages/qui-sommes-nous",
    "/pages/a-propos",
    "/pages/notre-histoire",
    "/qui-sommes-nous",
    "/a-propos",
    "/notre-histoire",
  ];
  for (const slug of EXACT) {
    if (path === slug || path === slug + "/") return 100;
  }

  // Disqualifiers — policy/help/coupon/etc pages that mention "about".
  const DISQUALIFY = /(coupon|shipping|return|refund|faq|policy|legal|privacy|terms|career|press|help|contact|warranty|affiliate|review)/;
  if (DISQUALIFY.test(path)) return -1;

  // Soft match — url contains about|story|mission.
  if (/(about|story|mission|histoire|qui-sommes)/.test(path)) return 50;

  return -1;
}

function pickAboutUrl(urls: string[]): string | null {
  let best: { url: string; score: number } | null = null;
  for (const url of urls) {
    const score = scoreAboutCandidate(url);
    if (score <= 0) continue;
    if (!best || score > best.score) best = { url, score };
  }
  return best?.url || null;
}

/**
 * Resolve brand name from homepage signals. Priority:
 *   1. JSON-LD Organization.name
 *   2. og:site_name
 *   3. application-name meta
 *   4. Title split — prefer segment matching hostname, else longest ≥3-char
 *   5. og:title (may be tagline-heavy, but better than hostname)
 *   6. Hostname, capitalized
 */
// Auth/cart/error page titles that should NOT become a brand name.
// "Login to Kite by Zerodha" → matches → falls through to compound recovery.
const LOGIN_TITLE_RE =
  /^(login|log\s*in|sign\s*in|signin|sign\s*up|signup|register|create\s+account|account|cart|basket|checkout|404|page\s+not\s+found|welcome|welcome\s+(back\s+)?to)\b/i;

function looksLikeLoginTitle(title: string): boolean {
  return !!title && LOGIN_TITLE_RE.test(title.trim());
}

// "Login to Kite by Zerodha" → { brand: "Zerodha", aliases: ["Kite"] }.
// "Sign in - Stripe"          → { brand: "Stripe", aliases: [] }.
// Returns null when no compound pattern recovers a plausible brand.
function recoverBrandFromLoginTitle(
  title: string,
  apex: string,
): { brand: string; aliases: string[] } | null {
  // Pattern A — "...X by Y"
  const byMatch = title.match(
    /^(?:login\s+to|log\s+in\s+to|sign\s+in\s+to|signin\s+to|welcome\s+(?:back\s+)?to|account\s+at)?\s*(.+?)\s+by\s+([\p{L}][\p{L}\d&'’\s\-]{1,40}?)\.?$/iu,
  );
  if (byMatch) {
    const product = byMatch[1].trim();
    const operator = byMatch[2].trim();
    if (operator.length >= 2 && operator.length <= 40) {
      const aliases: string[] = [];
      if (
        product &&
        product.length >= 2 &&
        product.length <= 40 &&
        product.toLowerCase() !== operator.toLowerCase()
      ) {
        aliases.push(product);
      }
      return { brand: operator, aliases };
    }
  }
  // Pattern B — separator-split, prefer apex match else last segment.
  const parts = title
    .split(/[|\-–—:·•]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.length <= 40);
  if (parts.length > 1) {
    const hostMatch = parts.find(
      (p) => p.toLowerCase().replace(/[\s.]/g, "") === apex,
    );
    return { brand: hostMatch ?? parts[parts.length - 1], aliases: [] };
  }
  return null;
}

// Pull alias candidates out of the title given the resolved brand. Catches
// the common "X by {brand}" / "Login to X by {brand}" pattern and emits
// the product token, the full "X by Brand" string, and the reverse
// "Brand X" form (which is how chatbots typically write it).
export function extractTitleAliases(title: string, brand: string): string[] {
  if (!title || !brand) return [];
  const aliases = new Set<string>();
  const escBrand = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const byMatch = title.match(
    new RegExp(
      `^(?:login\\s+to\\s+|log\\s+in\\s+to\\s+|sign\\s+in\\s+to\\s+|welcome\\s+(?:back\\s+)?to\\s+)?(.+?)\\s+by\\s+${escBrand}\\b`,
      "iu",
    ),
  );
  if (byMatch && byMatch[1]) {
    const x = byMatch[1].trim();
    if (
      x.length >= 2 &&
      x.length <= 40 &&
      x.toLowerCase() !== brand.toLowerCase()
    ) {
      aliases.add(x);
      aliases.add(`${x} by ${brand}`);
      aliases.add(`${brand} ${x}`);
    }
  }
  return Array.from(aliases);
}

function resolveBrandName(
  hostname: string,
  hp: {
    title: string;
    ogSiteName: string;
    applicationName: string;
    ogTitle: string;
    jsonLdOrgName: string;
  }
): string {
  if (hp.jsonLdOrgName) return hp.jsonLdOrgName;
  if (hp.ogSiteName) return hp.ogSiteName;
  if (hp.applicationName) return hp.applicationName;

  // Apex root — strip common TLDs.
  const apex = hostname
    .replace(/^www\./, "")
    .replace(/\.(com|co\.uk|co|io|net|org|shop|store|us|ca|de|fr|es|eu|au|nz)$/i, "")
    .toLowerCase();

  if (hp.title) {
    // Guard against login/auth/cart/error titles like "Login to Kite by Zerodha"
    // — recover the operating brand from the "X by Y" / "Action - Y" pattern.
    if (looksLikeLoginTitle(hp.title)) {
      const recovered = recoverBrandFromLoginTitle(hp.title, apex);
      if (recovered?.brand) return recovered.brand;
    }

    const parts = hp.title
      .split(/[|\-–—:·•]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);

    // Prefer a segment whose lowercased form matches the apex hostname.
    const hostMatch = parts.find(
      (p) => p.toLowerCase().replace(/[\s.]/g, "") === apex
    );
    if (hostMatch) return hostMatch.replace(/\.$/, "");

    // Prefer the shortest plausible "brand-looking" segment (≥3 chars,
    // not a sentence). Tolerate a single trailing period ("Hiut Denim Co.").
    const brandLike = parts
      .filter((p) => p.length >= 3 && p.length <= 40 && !/[!?]/.test(p))
      .filter((p) => !/\.\s+[A-Z]/.test(p)) // not a multi-sentence fragment
      .sort((a, b) => a.length - b.length);
    if (brandLike.length > 0) return brandLike[0].replace(/\.$/, "");

    // Single long segment (no separators) — split on sentence boundary and
    // take the first clause if it's reasonable as a brand name.
    if (parts.length === 1 && parts[0].length > 40) {
      const firstSentence = parts[0].split(/\.\s+/)[0].trim();
      if (firstSentence.length >= 3 && firstSentence.length <= 40) {
        return firstSentence.replace(/\.$/, "");
      }
    }

    if (parts.length > 0) return parts[0].replace(/\.$/, "");
  }

  if (hp.ogTitle) {
    const firstSeg = hp.ogTitle.split(/[|\-–—:·•]/)[0].trim();
    if (firstSeg.length >= 3) return firstSeg;
  }

  // Final fallback — capitalize the apex.
  return apex.charAt(0).toUpperCase() + apex.slice(1);
}

// ═══════════════════════════════════════════════════════════════════════════
// BACKWARD COMPATIBILITY
// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// GENERIC CRAWLER — for any non-Shopify site (SaaS, blogs, marketing sites)
// ═══════════════════════════════════════════════════════════════════════════
// Extracts the minimum `AEOProfile` shape the downstream pipeline needs:
// brandName, description, aboutContent, platform signal, plus "productTypes"
// inferred from H2 headings / nav labels / JSON-LD. Leaves collections +
// topProducts empty since the site likely doesn't sell catalog products.

function detectGenericPlatform(html: string): AEOProfile["platform"] {
  const lower = html.toLowerCase();
  if (/\/wp-content\/|\/wp-json\/|<meta name="generator" content="wordpress/i.test(lower)) {
    // Further check for WooCommerce
    if (/woocommerce/i.test(lower)) return "woocommerce";
    return "custom"; // plain WordPress — no WooCommerce adapter yet, treat as custom
  }
  return "custom";
}

/**
 * Best-effort extraction of "what this business is about" for a SaaS /
 * marketing / content site. Looks at:
 *   1. The <title> tag — often pipe-separated: "Invest in Bonds | Altifi"
 *   2. JSON-LD Service / Product / SoftwareApplication node names
 *   3. Navigation labels (Products, Features, Solutions, Platform)
 *   4. H2 headings on the homepage
 *   5. Meta keywords (if still set)
 * Filters out obvious nav noise (About, Login, Contact, Blog, etc.).
 */
function extractTopicsFromHomepage(html: string, brandName: string): string[] {
  const $ = cheerio.load(html);
  const candidates = new Set<string>();
  const brandLower = brandName.toLowerCase();

  const addIfGood = (raw: string) => {
    const text = raw.replace(/\s+/g, " ").trim();
    if (text.length < 3 || text.length > 60) return;
    if (text.toLowerCase() === brandLower) return;
    candidates.add(text);
  };

  // 1. <title> tag — pipe / dash / colon separated. Each non-brand segment
  // is a candidate topic. E.g. "Invest in Bonds Online | Fixed Income
  // Investments | Altifi" → ["Invest in Bonds Online", "Fixed Income
  // Investments"].
  const title = $("title").text().trim();
  if (title) {
    for (const seg of title.split(/[|–—•·]|\s-\s/)) {
      addIfGood(seg);
    }
  }

  // 2. og:title and meta keywords
  const ogTitle = $('meta[property="og:title"]').attr("content")?.trim() || "";
  if (ogTitle) {
    for (const seg of ogTitle.split(/[|–—•·]|\s-\s/)) {
      addIfGood(seg);
    }
  }
  const keywords = $('meta[name="keywords"]').attr("content")?.trim() || "";
  if (keywords) {
    for (const kw of keywords.split(/[,;]/)) addIfGood(kw);
  }

  // 3. JSON-LD nodes that describe offerings
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).html() || "");
      for (const item of flatJsonLd(data)) {
        const type = item["@type"];
        if (
          type === "Service" ||
          type === "Product" ||
          type === "SoftwareApplication" ||
          type === "Offer"
        ) {
          if (typeof item.name === "string") addIfGood(item.name);
          if (typeof item.category === "string") addIfGood(item.category);
        }
      }
    } catch {}
  });

  // 4. Top-level nav labels
  const NAV_NOISE = /^(home|about|about us|contact|contact us|careers|blog|login|sign in|sign up|sign-in|sign-up|pricing|faq|help|support|terms|privacy|legal|news|press|media|docs|documentation|resources|company|team|our team|customers|partners|\s*)$/i;
  $("header a, nav a, [role='navigation'] a").each((_, el) => {
    const text = $(el).text().trim();
    if (text.length < 2 || text.length > 40) return;
    if (NAV_NOISE.test(text)) return;
    addIfGood(text);
  });

  // 5. H2 headings (often describe product categories / features)
  $("h2").each((_, el) => {
    const text = $(el).text().trim();
    if (text.length < 3 || text.length > 60) return;
    if (/^(features|why|how|pricing|faq|testimonials|customers|trusted by|team|blog)$/i.test(text)) return;
    addIfGood(text);
  });

  // Normalize + dedupe case-insensitively (keep first-seen form)
  const seenLower = new Set<string>();
  const out: string[] = [];
  for (const c of candidates) {
    const k = c.toLowerCase();
    if (seenLower.has(k)) continue;
    seenLower.add(k);
    out.push(c);
  }
  return out.slice(0, 12);
}

/**
 * Derive "parent company" or "related brand" aliases from JSON-LD sameAs
 * URLs. Extracts the handle/slug from social media URLs — it's a good
 * proxy for the operating company (e.g. sameAs includes
 * `linkedin.com/company/northern-arc-capital` → "Northern Arc Capital").
 */
function extractAliasesFromSameAs(sameAs: string[], brandName: string): string[] {
  const brandLower = brandName.toLowerCase().replace(/\s+/g, "");

  // Process in priority order — LinkedIn and Twitter/X have the most
  // human-readable handles. YouTube channel IDs are opaque gibberish; only
  // keep YouTube when it's a @handle form.
  type Source = { priority: number; handle: string };
  const extracted: Source[] = [];

  for (const url of sameAs) {
    try {
      const u = new URL(url);
      const path = u.pathname.split("/").filter(Boolean);
      let handle = "";
      let priority = 9;

      if (u.hostname.includes("linkedin.com") && path[0] === "company") {
        handle = path[1] || "";
        priority = 1; // best signal — company URLs use real names
      } else if (u.hostname.includes("twitter.com") || u.hostname.includes("x.com")) {
        handle = (path[0] || "").replace(/^_+/, "");
        priority = 2;
      } else if (u.hostname.includes("instagram.com")) {
        handle = path[0] || "";
        priority = 3;
      } else if (u.hostname.includes("facebook.com")) {
        handle = path[0] || "";
        priority = 4;
      } else if (u.hostname.includes("youtube.com")) {
        // Only accept /@handle form; skip /channel/UCxxxxx (opaque IDs).
        if (path[0]?.startsWith("@")) handle = path[0].slice(1);
        priority = 5;
      }
      if (handle) extracted.push({ priority, handle });
    } catch {}
  }

  // Sort by priority (lower = better signal), then longer handles first so
  // "northern-arc-capital" beats "NorthernArc" when both are at priority 1.
  extracted.sort((a, b) => a.priority - b.priority || b.handle.length - a.handle.length);

  const seen = new Set<string>();
  const out: string[] = [];
  for (const { handle } of extracted) {
    // Filter junk handles: must contain at least one separator OR be
    // clearly a real name. All-lowercase 15+ chars with no separators is
    // usually a concatenated handle that doesn't decode cleanly.
    const hasSeparator = /[-_.\s]/.test(handle);
    const isOpaqueId = /^[A-Z]{2}[a-zA-Z0-9_-]{20,}$/.test(handle); // e.g. UCxxxx
    if (isOpaqueId) continue;
    if (!hasSeparator && handle.length > 20) continue;

    const words = handle
      .replace(/[-_.]+/g, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");

    if (!words) continue;
    const key = words.toLowerCase().replace(/\s+/g, "");
    if (key === brandLower) continue;
    if (seen.has(key)) continue;
    // Skip aliases shorter than 4 chars (unlikely to be meaningful)
    if (words.replace(/\s+/g, "").length < 4) continue;
    // Substring dedupe — if we've already kept a longer alias that contains
    // this one (or vice versa), skip. This merges "Northern Arc" +
    // "Northern Arc Capital" down to the longer, more specific form.
    const isSubstring = [...seen].some(
      (existing) => existing.includes(key) || key.includes(existing),
    );
    if (isSubstring) continue;
    seen.add(key);
    out.push(words);
  }

  return out.slice(0, 2);
}

/**
 * Scored search for an about/story page, independent of e-commerce patterns.
 */
async function findAboutPageGeneric(origin: string, $: cheerio.CheerioAPI): Promise<string | null> {
  const CANDIDATES = [
    "/about",
    "/about-us",
    "/company",
    "/our-story",
    "/story",
    "/mission",
    "/who-we-are",
    "/team",
    "/manifesto",
    "/qui-sommes-nous",
    "/a-propos",
  ];
  // Also harvest links from the homepage
  const fromLinks = new Set<string>();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") || "";
    if (!href) return;
    try {
      const abs = href.startsWith("http") ? href : new URL(href, origin).toString();
      if (new URL(abs).origin !== origin) return;
      const path = new URL(abs).pathname.toLowerCase();
      if (/\b(about|story|mission|company|team|who-we-are|manifesto|histoire|qui-sommes)\b/.test(path)) {
        fromLinks.add(abs);
      }
    } catch {}
  });

  // Try hand-picked paths first — they're usually the real about pages.
  for (const p of CANDIDATES) {
    const url = `${origin}${p}`;
    const res = await fetch_(url);
    if (res && res.status === 200 && res.body && res.body.length > 500) return url;
  }
  // Fall back to the first discovered link.
  for (const url of fromLinks) {
    const res = await fetch_(url);
    if (res && res.status === 200 && res.body && res.body.length > 500) return url;
  }
  return null;
}

/**
 * Crawl any website — not Shopify. Produces a minimal AEOProfile so the
 * rest of the pipeline (audit, question gen, LLM queries, rules, strategy)
 * runs the same way it does for Shopify stores.
 */
export async function crawlGenericSite(
  startUrl: string,
  onProgress?: (msg: string) => void,
): Promise<CrawlResult> {
  const origin = new URL(startUrl).origin;
  const hostname = new URL(origin).hostname;
  const log = (m: string) => {
    console.log(`[generic] ${m}`);
    onProgress?.(m);
  };

  log("1/3 Fetching homepage...");
  const homeRes = await fetch_(origin);
  if (!homeRes || !homeRes.body) {
    return { ok: false, reason: "fetch_failed" };
  }

  const $ = cheerio.load(homeRes.body);
  const homeTitle = $("title").text().trim();
  const homeDescription =
    $('meta[name="description"]').attr("content")?.trim() ||
    $('meta[property="og:description"]').attr("content")?.trim() ||
    "";
  if (looksLikeBotBlockPage(homeRes.body, homeTitle, homeDescription)) {
    log(
      `  → bot-block page detected (title="${homeTitle.slice(0, 60)}", desc="${homeDescription.slice(0, 60)}")`,
    );
    return { ok: false, reason: "bot_blocked" };
  }
  // Brand identity
  const identity = await extractBrandIdentity(origin, hostname);
  const hp = identity.hp;
  const brandName = identity.brandName;
  const brandAliases: string[] = [...identity.aliases];
  if (hp) {
    brandAliases.push(...hp.jsonLdAliases);
    brandAliases.push(...extractAliasesFromSameAs(hp.jsonLdSameAs, brandName));
    brandAliases.push(...extractTitleAliases(hp.title, brandName));
  }
  log(
    `  → "${brandName}" [source: ${identity.source}]${brandAliases.length ? ` (aliases: ${brandAliases.join(", ")})` : ""}`,
  );

  // Description — prefer authored copy over the title, which we reserve for topic extraction.
  let description =
    $('meta[name="description"]').attr("content")?.trim() ||
    $('meta[property="og:description"]').attr("content")?.trim() ||
    hp?.jsonLdOrgDescription ||
    hp?.description ||
    "";

  // If we still have nothing, fall back to the <title> — best of a bad
  // set for client-rendered SPAs where meta description is missing.
  if (!description && hp?.title) {
    description = hp.title;
  }

  // Platform family
  const platform = detectGenericPlatform(homeRes.body);
  log(`  → platform: ${platform}`);

  // About page
  log("2/3 About page...");
  let aboutContent: string | undefined;
  const aboutUrl = await findAboutPageGeneric(origin, $);
  if (aboutUrl) {
    const text = await scrapePageText(aboutUrl);
    if (text) aboutContent = text.slice(0, 3000);
    log(`  → ${aboutUrl}${text ? ` (${text.length}ch)` : ""}`);
  } else {
    log("  → no about page found");
  }

  // Topics / features (stand in for productTypes on non-commerce sites)
  log("3/3 Extracting topics / features...");
  const productTypes = extractTopicsFromHomepage(homeRes.body, brandName);
  log(`  → ${productTypes.length} topics: ${productTypes.slice(0, 5).join(", ")}`);

  const profile: AEOProfile = {
    url: origin,
    domain: hostname.replace(/^www\./, ""),
    brandName,
    brandAliases: sanitizeVendorList(brandAliases, brandName),
    tagline: description || undefined,
    description,
    aboutContent,
    productTypes,
    collections: [],
    subBrands: [],
    totalProductCount: 0,
    priceRange: null,
    topProducts: [],
    isShopify: false,
    platform,
    crawledAt: new Date().toISOString(),
  };

  // Log for parity with Shopify crawler
  try {
    const { writeFileSync, mkdirSync } = await import("fs");
    const { join } = await import("path");
    const logDir = join(process.cwd(), "logs");
    try {
      mkdirSync(logDir, { recursive: true });
    } catch {}
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    writeFileSync(
      join(logDir, `crawl-generic-${profile.domain}-${ts}.json`),
      JSON.stringify(profile, null, 2),
    );
  } catch {}

  return { ok: true, profile };
}

/**
 * V2 — returns a discriminated CrawlResult so callers can surface specific
 * failure reasons (not_shopify, sitemap_empty, etc.) instead of a generic
 * "couldn't crawl" message.
 *
 * Dispatch: try Shopify first (has the best catalog extraction). If the
 * site isn't Shopify OR the Shopify path fails mid-run, fall back to the
 * generic crawler. Only returns `{ ok: false }` when BOTH paths can't
 * produce anything usable.
 */
export async function crawlSiteV2(
  startUrl: string,
  maxPages: number = 10
): Promise<CrawlResult> {
  const shopifyResult = await crawlShopifyForAEO(startUrl, { topProductCount: maxPages });
  if (shopifyResult.ok) return shopifyResult;

  // Non-Shopify (or Shopify path bailed) → try generic extraction.
  // Any reason EXCEPT fetch_failed is worth a generic attempt.
  if (shopifyResult.reason !== "fetch_failed") {
    console.log(
      `[crawl] Shopify path returned ${shopifyResult.reason}; trying generic crawler`,
    );
    const generic = await crawlGenericSite(startUrl);
    if (generic.ok) return generic;
    return generic; // surface the generic failure reason
  }

  return shopifyResult;
}

export async function crawlSite(
  startUrl: string,
  maxPages: number = 10,
  onPage?: (page: CrawledPage, index: number) => void
): Promise<CrawledPage[]> {
  // Use the Shopify crawler, convert output to CrawledPage format
  const result = await crawlShopifyForAEO(startUrl, { topProductCount: maxPages });
  if (!result.ok) {
    console.warn(`[aeo] crawl failed: ${result.reason}`);
    return [];
  }
  const profile = result.profile;

  // Build a synthetic CrawledPage from the AEO profile
  const contentParts = [
    profile.description,
    profile.aboutContent || "",
    `Products: ${profile.productTypes.join(", ")}`,
    `Collections: ${profile.collections.map(c => c.name).join(", ")}`,
    `Top products: ${profile.topProducts.map(p => `${p.name} (${p.price || "N/A"})`).join(", ")}`,
    profile.priceRange ? `Price range: ${profile.priceRange.min}–${profile.priceRange.max} ${profile.priceRange.currency}` : "",
  ].filter(Boolean).join("\n\n");

  const page: CrawledPage = {
    url: profile.url,
    title: profile.brandName,
    description: profile.description,
    ogSiteName: profile.brandName,
    jsonLdOrg: {
      name: profile.brandName,
      alternateName: profile.brandAliases,
    },
    text: contentParts,
    links: [
      ...profile.topProducts.map(p => p.url),
      ...profile.collections.map(c => c.url),
    ],
  };

  onPage?.(page, 0);
  return [page];
}

/**
 * Convert an AEOProfile into the legacy SiteProfile shape used by
 * question-generator / llm-querier. Avoids the synthetic-page round-trip.
 */
export function aeoToSiteProfile(profile: AEOProfile): SiteProfile {
  const content = [
    profile.description,
    profile.aboutContent || "",
    `Products: ${profile.productTypes.join(", ")}`,
    `Collections: ${profile.collections.map((c) => c.name).join(", ")}`,
    `Top products: ${profile.topProducts.map((p) => `${p.name} (${p.price || "N/A"})`).join(", ")}`,
    profile.priceRange
      ? `Price range: ${profile.priceRange.min}–${profile.priceRange.max} ${profile.priceRange.currency}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    url: profile.url,
    domain: profile.domain,
    siteName: profile.brandName,
    brandAliases: profile.brandAliases,
    description: profile.description,
    content,
    pages: [
      {
        url: profile.url,
        title: profile.brandName,
        description: profile.description,
        ogSiteName: profile.brandName,
        jsonLdOrg: {
          name: profile.brandName,
          alternateName: profile.brandAliases,
        },
        text: content,
        links: [
          ...profile.topProducts.map((p) => p.url),
          ...profile.collections.map((c) => c.url),
        ],
      },
    ],
  };
}

export function buildSiteProfile(url: string, pages: CrawledPage[]): SiteProfile {
  const homepage = pages[0];
  const domain = new URL(url).hostname.replace(/^www\./, "");

  return {
    url,
    domain,
    siteName: homepage?.ogSiteName || homepage?.title || domain,
    brandAliases: homepage?.jsonLdOrg?.alternateName
      ? (Array.isArray(homepage.jsonLdOrg.alternateName)
          ? homepage.jsonLdOrg.alternateName
          : [homepage.jsonLdOrg.alternateName])
      : [],
    description: homepage?.description || "",
    content: homepage?.text || "",
    pages,
  };
}

export async function detectBrandAliases(
  profile: SiteProfile
): Promise<{ aliases: string[]; brandName?: string }> {
  // The Shopify crawler already extracts aliases — no Claude call needed
  return {
    aliases: profile.brandAliases || [],
    brandName: profile.siteName,
  };
}

// ─── Utilities ──────────────────────────────────────────────────────────────

async function fetch_(url: string, json = false): Promise<{ status: number; body: string } | null> {
  // Native fetch — works on Vercel serverless without bundling adm-zip /
  // browser-fingerprint data files. Most e-commerce targets accept a plain
  // desktop UA without TLS fingerprinting.
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: json ? "application/json" : "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    clearTimeout(timeout);
    if (res.status !== 200) return null;
    const body = await res.text();
    return { status: 200, body };
  } catch {
    return null;
  }
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/&\w+;/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Detects bot-protection / maintenance / challenge pages served in place of
 * the real homepage. Myntra, sites behind Cloudflare Bot Fight, Akamai,
 * Incapsula, and PerimeterX all return 200 OK with a decoy page when they
 * don't like the request — we need to fail loud instead of extracting
 * "Site Maintenance" as the brand name.
 *
 * Conservative: only fires on strong signals (title patterns uniquely
 * associated with challenge pages, or third-party bot-protection script
 * markers in the body).
 */
function looksLikeBotBlockPage(
  body: string,
  title: string,
  description?: string,
): boolean {
  const phrasePatterns = [
    /site maintenance/,
    /under maintenance/,
    /just a moment/,
    /access denied/,
    /attention required/,
    /checking your browser/,
    /verify you are (?:a )?human/,
    /request unsuccessful/,
    /press (?:and |& )?hold/,
    /are you a robot/,
    /please enable (?:js|javascript|cookies)/,
    /bot (?:detection|protection|verification)/,
    /security check/,
    /pardon our interruption/,
  ];
  const titleLower = title.toLowerCase();
  if (phrasePatterns.some((rx) => rx.test(titleLower))) return true;

  // Meta description is also a strong signal — Myntra sets both <title>
  // and <meta name="description"> to "Site Maintenance".
  if (description) {
    const descLower = description.toLowerCase();
    if (phrasePatterns.some((rx) => rx.test(descLower))) return true;
  }

  // Third-party bot-protection script fingerprints — very strong signals.
  const bodyMarkers = [
    "cf-chl-bypass",
    "cdn-cgi/challenge-platform",
    "__cf_chl_rt_tk",
    "_Incapsula_Resource",
    "px-captcha",
    "distilnetworks.com",
  ];
  if (bodyMarkers.some((m) => body.includes(m))) return true;

  return false;
}

function extractHandle(url: string, type: "products" | "collections"): string | null {
  try { return new URL(url).pathname.match(new RegExp(`/${type}/([^/?#]+)`))?.[1] || null; }
  catch { return null; }
}

function decode(s: string): string {
  return s.replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
}

function flatJsonLd(data: any): any[] {
  const items = Array.isArray(data) ? data : [data];
  const result = [...items];
  for (const item of items) {
    if (item["@graph"]) result.push(...item["@graph"]);
  }
  return result;
}
