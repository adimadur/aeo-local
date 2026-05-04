import * as cheerio from "cheerio";
import type {
  PageSignals,
  PlatformContext,
  RobotsAccess,
  SchemaNode,
  SchemaSnapshot,
  TechnicalAudit,
} from "./types";
import type { AEOProfile } from "./crawler";

// ═══════════════════════════════════════════════════════════════════════════
// TECHNICAL AUDIT — AI-SEO signals from the live site
// ═══════════════════════════════════════════════════════════════════════════
// Platform-agnostic HTTP checks. Works identically on Shopify / WooCommerce /
// custom stacks. Output is factual (no grades) — the rule engine consumes it.
//
// Samples:
//   • robots.txt (AI-bot access)
//   • llms.txt (presence + size)
//   • Homepage + up to 5 products + up to 3 collections (per-page signals +
//     JSON-LD completeness)
//   • Sitemap lastmod (freshness)
//   • Theme family + installed SEO apps (conflict detection)
// ═══════════════════════════════════════════════════════════════════════════

const AI_BOTS = [
  "GPTBot",
  "ChatGPT-User",
  "ClaudeBot",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "CCBot",
  "cohere-ai",
  "Bytespider",
  "Meta-ExternalAgent",
] as const;

const FETCH_TIMEOUT_MS = 8000;
const USER_AGENT =
  "Mozilla/5.0 (compatible; GEO-Audit-Bot/1.0; +https://example.com)";

const MAX_PRODUCT_SAMPLES = 5;
const MAX_COLLECTION_SAMPLES = 3;

async function fetchText(
  url: string,
): Promise<{ status: number; body: string } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml,text/plain",
      },
    });
    clearTimeout(timeout);
    if (res.status >= 400) return { status: res.status, body: "" };
    const body = await res.text();
    return { status: res.status, body };
  } catch {
    return null;
  }
}

// ─── robots.txt ─────────────────────────────────────────────────────────────

function parseRobots(body: string): RobotsAccess[] {
  type Group = { agents: string[]; disallows: string[]; allows: string[] };
  const groups: Group[] = [];
  let current: Group | null = null;
  const lines = body.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const m = line.match(/^([a-zA-Z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();

    if (key === "user-agent") {
      if (!current || current.disallows.length > 0 || current.allows.length > 0) {
        current = { agents: [val], disallows: [], allows: [] };
        groups.push(current);
      } else {
        current.agents.push(val);
      }
    } else if (current && key === "disallow") {
      current.disallows.push(val);
    } else if (current && key === "allow") {
      current.allows.push(val);
    }
  }

  const lookup = (botName: string): RobotsAccess => {
    const botLower = botName.toLowerCase();
    const specific = groups.find((g) =>
      g.agents.some((a) => a.toLowerCase() === botLower),
    );
    const wildcard = groups.find((g) => g.agents.includes("*"));
    const group = specific || wildcard || null;
    if (!group) return { bot: botName, allowed: true };

    const blocksEverything = group.disallows.some((d) => d === "/");
    const hasRootAllow = group.allows.some((a) => a === "/" || a === "/*");

    if (blocksEverything && !hasRootAllow) {
      return {
        bot: botName,
        allowed: false,
        disallowedPaths: group.disallows,
      };
    }
    return {
      bot: botName,
      allowed: true,
      disallowedPaths:
        group.disallows.length > 0 ? group.disallows : undefined,
    };
  };

  return AI_BOTS.map(lookup);
}

// ─── JSON-LD schema ─────────────────────────────────────────────────────────

/**
 * Required-for-rich-results field sets per schema.org type.
 * Field paths use dot notation for nested access (e.g. "offers.price").
 */
const REQUIRED_FIELDS: Record<string, string[]> = {
  Product: [
    "name",
    "image",
    "offers.price",
    "offers.priceCurrency",
    "offers.availability",
  ],
  ProductGroup: ["name", "image", "offers.price", "offers.priceCurrency"],
  Organization: ["name", "url", "logo", "sameAs"],
  FAQPage: ["mainEntity"],
  BreadcrumbList: ["itemListElement"],
};

function hasNestedField(node: Record<string, unknown>, path: string): boolean {
  const parts = path.split(".");
  let cur: unknown = node;
  for (const p of parts) {
    if (!cur || typeof cur !== "object") return false;
    const obj = cur as Record<string, unknown>;
    // For `offers.price` style — `offers` may be an object OR array of offers.
    if (p in obj) {
      cur = obj[p];
      continue;
    }
    // Array fall-through: if current is an array, use first element.
    if (Array.isArray(cur) && cur.length > 0) {
      const first = cur[0] as Record<string, unknown>;
      if (first && typeof first === "object" && p in first) {
        cur = first[p];
        continue;
      }
    }
    return false;
  }
  // Empty string or empty array counts as missing.
  if (cur === "" || (Array.isArray(cur) && cur.length === 0)) return false;
  return cur !== undefined && cur !== null;
}

function extractSchemaNodes(html: string): SchemaNode[] {
  const $ = cheerio.load(html);
  const nodes: SchemaNode[] = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    const txt = $(el).contents().text() || $(el).html() || "";
    if (!txt) return;
    let data: unknown;
    try {
      data = JSON.parse(txt);
    } catch {
      return;
    }
    const items: unknown[] = [];
    if (Array.isArray(data)) items.push(...data);
    else items.push(data);
    // Flatten @graph
    for (const item of [...items]) {
      if (
        item &&
        typeof item === "object" &&
        Array.isArray((item as Record<string, unknown>)["@graph"])
      ) {
        items.push(
          ...((item as Record<string, unknown>)["@graph"] as unknown[]),
        );
      }
    }
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const t = obj["@type"];
      const typeNames: string[] = [];
      if (typeof t === "string") typeNames.push(t);
      else if (Array.isArray(t))
        t.forEach((x) => typeof x === "string" && typeNames.push(x));

      for (const type of typeNames) {
        const fields = Object.keys(obj).filter((k) => !k.startsWith("@"));
        const required = REQUIRED_FIELDS[type] || [];
        const missingRequired = required.filter(
          (path) => !hasNestedField(obj, path),
        );
        nodes.push({ type, fields, missingRequired });
      }
    }
  });

  return nodes;
}

// ─── Per-page signals (meta desc, canonical, OG, h1, SSR) ──────────────────

function extractPageSignals(
  url: string,
  status: number,
  body: string,
  expectedTextIncludes: string | null,
): PageSignals {
  const $ = cheerio.load(body);

  const metaDescContent = ($('meta[name="description"]').attr("content") || "").trim();
  const metaDescLen = metaDescContent.length;

  const canonicalHref = ($('link[rel="canonical"]').attr("href") || "").trim();
  // "selfChain" = canonical points to the same URL (fine) but also includes
  // fragment/query that the crawled URL doesn't. We flag only obvious loops.
  const selfChain =
    canonicalHref !== "" &&
    canonicalHref.replace(/\/+$/, "") === url.replace(/\/+$/, "");
  // A truly self-referential canonical is expected; we flag BAD canonical
  // chains (canonical to a page that then canonicals somewhere else). That
  // requires a second fetch — skipped here for cost. Mark `selfChain: false`
  // whenever canonical is well-formed.

  const ogTitle = !!$('meta[property="og:title"]').attr("content");
  const ogDescription = !!$('meta[property="og:description"]').attr("content");
  const ogImage = !!$('meta[property="og:image"]').attr("content");

  const h1Count = $("h1").length;

  // SSR score — body text length + whether expected text is present.
  // Remove scripts/styles first so skeleton loaders don't inflate count.
  $("script, style, noscript").remove();
  const bodyText = ($("body").text() || "").replace(/\s+/g, " ").trim();
  const textLenScore = Math.min(bodyText.length / 500, 1);
  const expectedPresent = expectedTextIncludes
    ? bodyText.toLowerCase().includes(expectedTextIncludes.toLowerCase())
      ? 1
      : 0
    : 1; // no expectation → don't penalise
  const ssrScore = (textLenScore + expectedPresent) / 2;

  return {
    url,
    status,
    metaDescription: {
      present: metaDescLen > 0,
      length: metaDescLen,
      inRange: metaDescLen >= 50 && metaDescLen <= 160,
    },
    canonical: {
      present: canonicalHref.length > 0,
      url: canonicalHref || null,
      selfChain: selfChain && false, // reserved — never flag without a second hop
    },
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      image: ogImage,
      complete: ogTitle && ogDescription && ogImage,
    },
    h1Count,
    ssrScore,
  };
}

// ─── sitemap lastmod ────────────────────────────────────────────────────────

async function newestLastmod(origin: string): Promise<string | null> {
  const indexRes = await fetchText(`${origin}/sitemap.xml`);
  if (!indexRes || !indexRes.body) return null;
  const $ = cheerio.load(indexRes.body, { xml: true });

  const dates: number[] = [];
  $("lastmod").each((_, el) => {
    const v = $(el).text().trim();
    const t = Date.parse(v);
    if (!Number.isNaN(t)) dates.push(t);
  });

  if (dates.length === 0) {
    const childLocs: string[] = [];
    $("sitemap > loc").each((_, el) => {
      const loc = $(el).text().trim();
      if (/sitemap[_/]products/i.test(loc)) childLocs.push(loc);
    });
    if (childLocs.length > 0) {
      const subRes = await fetchText(childLocs[0]);
      if (subRes?.body) {
        const $$ = cheerio.load(subRes.body, { xml: true });
        $$("lastmod").each((_, el) => {
          const v = $$(el).text().trim();
          const t = Date.parse(v);
          if (!Number.isNaN(t)) dates.push(t);
        });
      }
    }
  }

  if (dates.length === 0) return null;
  const newest = Math.max(...dates);
  return new Date(newest).toISOString();
}

// ─── heading structure (about page) ────────────────────────────────────────

function countHeadings(html: string): { h1: number; h2: number; h3: number } {
  const $ = cheerio.load(html);
  return {
    h1: $("h1").length,
    h2: $("h2").length,
    h3: $("h3").length,
  };
}

// ─── Platform context detection ─────────────────────────────────────────────

const SEO_APP_SIGNATURES: { name: string; pattern: RegExp }[] = [
  { name: "JSON-LD for SEO", pattern: /json-ld-for-seo|jsonld-for-seo/i },
  { name: "Schema Plus", pattern: /schema-plus|schemaplus/i },
  { name: "Smart SEO", pattern: /smart-seo-bird|smartseo/i },
  { name: "Yoast for Shopify", pattern: /yoast/i },
  { name: "TinyIMG SEO", pattern: /tiny-img|tinyimg/i },
  { name: "SEO Manager", pattern: /seo-?manager/i },
  { name: "Plug in SEO", pattern: /plug-?in-?seo/i },
];

function detectThemeFamily(html: string): PlatformContext["themeFamily"] {
  const lower = html.toLowerCase();
  if (/shopify\/hydrogen|oxygen-custom/.test(lower)) return "hydrogen";
  if (/theme-name:\s*dawn|shopify\/dawn|class="[^"]*dawn/.test(lower))
    return "dawn";
  if (/shopify\/refresh|theme-name:\s*refresh/.test(lower)) return "refresh";
  // Vintage detection — no sections/main-product pattern, uses
  // templates/product.liquid. Proxy: the page has no `section-` class hooks.
  if (/<meta name="generator" content="shopify"/i.test(html)) {
    if (/section-main-product|main-product-section/.test(lower)) {
      return "custom"; // os2.0-ish but not a known stock theme
    }
    return "vintage";
  }
  return "unknown";
}

function detectSeoApps(html: string): string[] {
  const found = new Set<string>();
  for (const { name, pattern } of SEO_APP_SIGNATURES) {
    if (pattern.test(html)) found.add(name);
  }
  return [...found];
}

// ─── Main ───────────────────────────────────────────────────────────────────

export async function runTechnicalAudit(
  aeo: AEOProfile,
): Promise<TechnicalAudit> {
  const origin = aeo.url.replace(/\/+$/, "");

  const productUrls = aeo.topProducts
    .slice(0, MAX_PRODUCT_SAMPLES)
    .map((p) => p.url);
  const collectionUrls = aeo.collections
    .slice(0, MAX_COLLECTION_SAMPLES)
    .map((c) => c.url);

  // Kick off everything in parallel — this is the slowest phase of a report
  // so parallelism matters.
  const [
    robotsRes,
    llmsRes,
    homepageRes,
    productResponses,
    collectionResponses,
    aboutRes,
    lastmod,
  ] = await Promise.all([
    fetchText(`${origin}/robots.txt`),
    fetchText(`${origin}/llms.txt`),
    fetchText(origin),
    Promise.all(productUrls.map((u) => fetchText(u))),
    Promise.all(collectionUrls.map((u) => fetchText(u))),
    aeo.aboutContent ? fetchText(aeo.url) : Promise.resolve(null),
    newestLastmod(origin),
  ]);

  // robots
  const robotsAccess =
    robotsRes && robotsRes.body
      ? parseRobots(robotsRes.body)
      : AI_BOTS.map((b) => ({ bot: b, allowed: true }) as RobotsAccess);

  // llms.txt
  const llmsPresent = !!(
    llmsRes &&
    llmsRes.status === 200 &&
    llmsRes.body.trim().length > 0
  );
  const llmsBytes = llmsPresent ? llmsRes!.body.length : 0;

  // schema + page signals across all sampled URLs
  const schema: SchemaSnapshot[] = [];
  const pages: PageSignals[] = [];

  const pushPage = (
    url: string,
    res: { status: number; body: string } | null,
    expectedText: string | null,
  ) => {
    if (!res || !res.body) return;
    const nodes = extractSchemaNodes(res.body);
    schema.push({
      url,
      nodes,
      types: nodes.map((n) => n.type), // back-compat flat list
    });
    pages.push(extractPageSignals(url, res.status, res.body, expectedText));
  };

  pushPage(origin, homepageRes, aeo.brandName || null);
  productUrls.forEach((url, i) =>
    pushPage(url, productResponses[i], aeo.topProducts[i]?.name || null),
  );
  collectionUrls.forEach((url, i) =>
    pushPage(url, collectionResponses[i], aeo.collections[i]?.name || null),
  );

  // Platform context — use homepage + one product page for signal diversity.
  const contextSources = [homepageRes?.body, productResponses[0]?.body]
    .filter((b): b is string => !!b)
    .join("\n");
  const themeFamily = homepageRes?.body
    ? detectThemeFamily(homepageRes.body)
    : "unknown";
  const seoAppsDetected = contextSources ? detectSeoApps(contextSources) : [];

  // Duplicate-schema risk = more than one Product node on any sampled product.
  const duplicateSchemaRisk = productUrls.some((url) => {
    const snap = schema.find((s) => s.url === url);
    if (!snap) return false;
    return snap.nodes.filter((n) => n.type === "Product").length > 1;
  });

  const platformContext: PlatformContext = {
    themeFamily,
    seoAppsDetected,
    duplicateSchemaRisk,
  };

  // freshness
  const freshnessDays = lastmod
    ? Math.floor((Date.now() - Date.parse(lastmod)) / (1000 * 60 * 60 * 24))
    : null;

  const aboutPageHeadings = aboutRes?.body ? countHeadings(aboutRes.body) : null;

  return {
    checkedAt: new Date().toISOString(),
    robots: {
      fetched: !!(robotsRes && robotsRes.body),
      access: robotsAccess,
    },
    llmsTxt: {
      present: llmsPresent,
      bytes: llmsBytes,
      url: `${origin}/llms.txt`,
    },
    schema,
    pages,
    sitemapLastmod: lastmod,
    freshnessDays,
    aboutPageHeadings,
    platformContext,
  };
}
