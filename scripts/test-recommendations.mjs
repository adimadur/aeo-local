// Unit-ish test of the recommendation rule engine — no LLM calls.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const createJiti = require("jiti");
const jiti = createJiti(process.cwd(), { interopDefault: true, esmResolve: true });

const { runRecommendationRules } = jiti("./lib/report-analyzer.ts");

// ─── Fixtures ───

function mkReport(over = {}) {
  return {
    url: "https://example.com",
    siteName: "Example",
    overallScore: 50,
    mentionRate: 50,
    citationRate: 30,
    avgMentionPosition: "mid",
    sentimentBreakdown: { positive: 5, neutral: 10, negative: 2 },
    perLLM: [
      { provider: "chatgpt", score: 55, mentionCount: 10, citationCount: 3, avgPosition: "mid" },
      { provider: "gemini", score: 50, mentionCount: 8, citationCount: 2, avgPosition: "late" },
      { provider: "perplexity", score: 45, mentionCount: 7, citationCount: 2, avgPosition: "mid" },
    ],
    perQuestion: [
      { question: "best X", category: "discovery", results: [{ provider: "chatgpt", mentioned: true, mentionType: "direct", mentionPosition: "mid", sentiment: "positive", keywords: [], citations: [], answer: "", score: 1 }] },
    ],
    competitors: [
      { name: "Competitor A", mentionCount: 20, citationCount: 5 },
    ],
    ...over,
  };
}

function mkSchema(url, nodes) {
  return {
    url,
    types: nodes.map((n) => n.type),
    nodes,
  };
}

function mkAudit(over = {}) {
  return {
    checkedAt: new Date().toISOString(),
    robots: { fetched: true, access: [{ bot: "GPTBot", allowed: true }] },
    llmsTxt: { present: true, bytes: 500, url: "https://example.com/llms.txt" },
    schema: [
      mkSchema("https://example.com", [
        { type: "Organization", fields: ["name", "url", "logo", "sameAs"], missingRequired: [] },
        { type: "WebSite", fields: ["name"], missingRequired: [] },
      ]),
      mkSchema("https://example.com/products/x", [
        {
          type: "Product",
          fields: ["name", "image", "offers"],
          missingRequired: [],
        },
      ]),
    ],
    pages: [],
    sitemapLastmod: new Date().toISOString(),
    freshnessDays: 20,
    aboutPageHeadings: { h1: 1, h2: 5, h3: 8 },
    platformContext: {
      themeFamily: "dawn",
      seoAppsDetected: [],
      duplicateSchemaRisk: false,
    },
    ...over,
  };
}

function mkAeo(over = {}) {
  return {
    url: "https://example.com",
    domain: "example.com",
    brandName: "Example",
    brandAliases: [],
    description: "",
    productTypes: ["Shirts", "Pants"],
    collections: [{ name: "New Arrivals", handle: "new", url: "https://example.com/collections/new" }],
    subBrands: [],
    totalProductCount: 100,
    priceRange: null,
    topProducts: [{ name: "Test Product", handle: "test", url: "https://example.com/products/test" }],
    isShopify: true,
    platform: "shopify",
    crawledAt: new Date().toISOString(),
    ...over,
  };
}

// ─── Cases ───

const cases = [
  {
    name: "healthy site — no rules fire",
    ctx: { report: mkReport(), audit: mkAudit(), aeo: mkAeo() },
    expect: (recs) => recs.length === 0,
  },
  {
    name: "robots blocks GPTBot → P0 technical",
    ctx: {
      report: mkReport(),
      audit: mkAudit({
        robots: {
          fetched: true,
          access: [
            { bot: "GPTBot", allowed: false, disallowedPaths: ["/"] },
            { bot: "ClaudeBot", allowed: true },
          ],
        },
      }),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) =>
          r.id === "robots-blocks-ai" &&
          r.severity === "P0" &&
          r.intent === "unblock-ai-crawlers" &&
          r.remediation.kind === "shopify-admin-setting",
      ),
  },
  {
    name: "no llms.txt → P1 technical → shopify-app-install remediation",
    ctx: {
      report: mkReport(),
      audit: mkAudit({ llmsTxt: { present: false, bytes: 0, url: "https://example.com/llms.txt" } }),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) =>
          r.id === "llms-txt-missing" &&
          r.remediation.kind === "shopify-app-install" &&
          r.remediation.steps.some(
            (s) =>
              s.kind === "app-install" &&
              s.appStoreUrl?.startsWith("https://apps.shopify.com/"),
          ),
      ),
  },
  {
    name: "no product schema → P0 technical → theme-edit remediation with Liquid snippet",
    ctx: {
      report: mkReport(),
      audit: mkAudit({
        schema: [
          mkSchema("https://example.com", [
            { type: "WebSite", fields: ["name"], missingRequired: [] },
          ]),
          mkSchema("https://example.com/products/x", [
            { type: "BreadcrumbList", fields: ["itemListElement"], missingRequired: [] },
          ]),
        ],
      }),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) =>
          r.id === "schema-product-missing" &&
          r.severity === "P0" &&
          r.remediation.kind === "shopify-theme-edit" &&
          r.remediation.steps.some(
            (s) =>
              s.kind === "theme-file-create" &&
              /snippets\/json-ld-product\.liquid/.test(s.file),
          ) &&
          r.remediation.steps.some(
            (s) =>
              s.kind === "theme-file-append" &&
              /main-product\.liquid|product\.liquid/.test(s.file),
          ),
      ),
  },
  {
    name: "conflict: SEO app detected → schema recommends configuring that app",
    ctx: {
      report: mkReport(),
      audit: mkAudit({
        schema: [
          mkSchema("https://example.com", []),
          mkSchema("https://example.com/products/x", []),
        ],
        platformContext: {
          themeFamily: "dawn",
          seoAppsDetected: ["JSON-LD for SEO"],
          duplicateSchemaRisk: false,
        },
      }),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) =>
          r.id === "schema-product-missing" &&
          r.remediation.kind === "shopify-app-install" &&
          r.remediation.steps.some(
            (s) => s.kind === "app-install" && s.appName === "JSON-LD for SEO",
          ),
      ),
  },
  {
    name: "vintage theme → schema remediation targets templates/product.liquid",
    ctx: {
      report: mkReport(),
      audit: mkAudit({
        schema: [
          mkSchema("https://example.com", []),
          mkSchema("https://example.com/products/x", []),
        ],
        platformContext: {
          themeFamily: "vintage",
          seoAppsDetected: [],
          duplicateSchemaRisk: false,
        },
      }),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) =>
          r.id === "schema-product-missing" &&
          r.remediation.steps.some(
            (s) =>
              s.kind === "theme-file-append" &&
              s.file === "templates/product.liquid",
          ),
      ),
  },
  {
    name: "stale sitemap → bulk-product-update remediation capped at top N",
    ctx: {
      report: mkReport(),
      audit: mkAudit({ freshnessDays: 200 }),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) =>
          r.id === "content-stale" &&
          r.remediation.kind === "shopify-bulk-product-update" &&
          r.remediation.steps.some(
            (s) =>
              s.kind === "product-bulk-refresh" &&
              s.strategy === "top-N-by-sales" &&
              s.count > 0 &&
              s.count <= 50,
          ),
      ),
  },
  {
    name: "strategy-only: citation gap",
    ctx: {
      report: mkReport({ mentionRate: 70, citationRate: 10 }),
      audit: mkAudit(),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) =>
          r.id === "citation-gap" &&
          r.intent === "improve-citation-content" &&
          r.remediation.kind === "strategy-only",
      ),
  },
  {
    name: "strategy-only: low mention rate",
    ctx: {
      report: mkReport({ mentionRate: 10 }),
      audit: mkAudit(),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) => r.id === "low-mention-rate" && r.remediation.kind === "strategy-only",
      ),
  },
  {
    name: "strategy-only: competitor 2x dominance",
    ctx: {
      report: mkReport({
        perLLM: [
          { provider: "chatgpt", score: 40, mentionCount: 5, citationCount: 1, avgPosition: "mid" },
        ],
        competitors: [{ name: "Big Rival", mentionCount: 20, citationCount: 5 }],
      }),
      audit: mkAudit(),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) => r.id === "competitor-dominance" && r.remediation.kind === "strategy-only",
      ),
  },
  {
    name: "strategy-only: per-LLM variance",
    ctx: {
      report: mkReport({
        perLLM: [
          { provider: "chatgpt", score: 80, mentionCount: 10, citationCount: 3, avgPosition: "early" },
          { provider: "gemini", score: 20, mentionCount: 2, citationCount: 0, avgPosition: "late" },
          { provider: "perplexity", score: 50, mentionCount: 5, citationCount: 1, avgPosition: "mid" },
        ],
      }),
      audit: mkAudit(),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) => r.id === "llm-variance" && r.remediation.kind === "strategy-only",
      ),
  },
  {
    name: "strategy-only: negative sentiment skew",
    ctx: {
      report: mkReport({ sentimentBreakdown: { positive: 2, neutral: 2, negative: 10 } }),
      audit: mkAudit(),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) => r.id === "sentiment-negative" && r.remediation.kind === "strategy-only",
      ),
  },
  {
    name: "strategy-only: discovery invisible",
    ctx: {
      report: mkReport({
        perQuestion: [
          { question: "best X", category: "discovery", results: [{ provider: "chatgpt", mentioned: false, mentionType: "none", mentionPosition: "none", sentiment: "none", keywords: [], citations: [], answer: "", score: 0 }] },
          { question: "best Y", category: "discovery", results: [{ provider: "chatgpt", mentioned: false, mentionType: "none", mentionPosition: "none", sentiment: "none", keywords: [], citations: [], answer: "", score: 0 }] },
        ],
      }),
      audit: mkAudit(),
      aeo: mkAeo(),
    },
    expect: (recs) =>
      recs.some(
        (r) =>
          r.id === "discovery-invisible" &&
          r.remediation.kind === "strategy-only",
      ),
  },
  {
    name: "unknown platform (WooCommerce etc) → falls back to strategy-only",
    ctx: {
      report: mkReport(),
      audit: mkAudit({
        schema: [
          mkSchema("https://example.com", []),
          mkSchema("https://example.com/products/x", []),
        ],
      }),
      aeo: mkAeo({ platform: "woocommerce" }),
    },
    expect: (recs) => {
      // schema-product-missing fires; fallback adapter maps to strategy-only.
      const r = recs.find((x) => x.id === "schema-product-missing");
      return !!r && r.remediation.kind === "strategy-only";
    },
  },
];

// ─── Global assertions (plan verification) ───

function assertGlobals(allRecs) {
  const issues = [];

  for (const r of allRecs) {
    if (!r.remediation) issues.push(`[${r.id}] missing remediation`);
    if (!r.intent) issues.push(`[${r.id}] missing intent`);
    if (!r.remediation?.verify?.signal) {
      issues.push(`[${r.id}] empty verify.signal`);
    }

    // P0/P1 technical rules must have an executable remediation on Shopify.
    // Other platforms legitimately fall back to strategy-only until their
    // adapters ship (that's the whole point of the graceful fallback).
    if (
      r.aeoPlatform === "shopify" &&
      r.category === "technical" &&
      (r.severity === "P0" || r.severity === "P1") &&
      r.remediation?.kind === "strategy-only"
    ) {
      issues.push(`[${r.id}] technical ${r.severity} rec is strategy-only on Shopify`);
    }

    // shopify-theme-edit steps[].file must be in a known Shopify theme dir.
    if (r.remediation?.kind === "shopify-theme-edit") {
      for (const s of r.remediation.steps) {
        if (s.kind === "theme-file-create" || s.kind === "theme-file-append" || s.kind === "theme-file-edit") {
          if (!/^(sections|snippets|templates|layout|config)\//.test(s.file)) {
            issues.push(`[${r.id}] theme file outside known dir: ${s.file}`);
          }
        }
      }
    }

    // shopify-app-install must have an apps.shopify.com URL.
    if (r.remediation?.kind === "shopify-app-install") {
      for (const s of r.remediation.steps) {
        if (s.kind === "app-install" && !s.appStoreUrl.startsWith("https://apps.shopify.com/")) {
          issues.push(`[${r.id}] non-Shopify app store URL: ${s.appStoreUrl}`);
        }
      }
    }
  }

  return issues;
}

// ─── Run ───

let failed = 0;
const collected = [];
for (const c of cases) {
  const recs = runRecommendationRules(c.ctx);
  const ok = c.expect(recs);
  console.log(`${ok ? "✓" : "✗"} ${c.name}`);
  if (!ok) {
    failed++;
    console.log(`    got: ${JSON.stringify(recs.map((r) => ({ id: r.id, kind: r.remediation?.kind })))}`);
  }
  for (const r of recs) {
    collected.push({ ...r, aeoPlatform: c.ctx.aeo?.platform });
  }
}

const issues = assertGlobals(collected);
if (issues.length > 0) {
  console.error(`\nGlobal assertions failed:`);
  for (const i of issues) console.error(`  ✗ ${i}`);
  process.exit(1);
}

if (failed > 0) {
  console.error(`\n${failed} rule test(s) failed.`);
  process.exit(1);
}
console.log(`\nAll ${cases.length} rule tests passed + ${collected.length} recs passed global assertions.`);
