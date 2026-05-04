import type { PlatformAdapter, RemediationBuilder } from "./types";
import { strategyOnly } from "./types";
import type { Remediation } from "@/lib/types";

// ═══════════════════════════════════════════════════════════════════════════
// SHOPIFY PLATFORM ADAPTER
// ═══════════════════════════════════════════════════════════════════════════
// Every intent the rule engine can emit maps to a deterministic Remediation
// here. Snippets are battle-tested templates copied from Shopify docs and
// public best-practice sources; they are never LLM-generated.
//
// The fix agent (future, separate project) reads `remediation.kind` and
// routes to the right Shopify Admin API path.
// ═══════════════════════════════════════════════════════════════════════════

// ─── Liquid templates (static data, not per-store generated) ────────────────

/**
 * Canonical Product JSON-LD snippet. Uses Shopify's Liquid `product` object.
 * Reference: https://shopify.dev/docs/storefronts/themes/seo
 */
const PRODUCT_JSONLD_LIQUID = `{%- comment -%}
  GEO-audit snippet: renders schema.org/Product JSON-LD for every product page.
  Required fields for rich results: name, image, offers.price, offers.priceCurrency, offers.availability.
{%- endcomment -%}
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": {{ product.title | json }},
  "image": {{ product.featured_image | image_url: width: 1200 | prepend: "https:" | json }},
  "description": {{ product.description | strip_html | truncatewords: 80 | json }},
  "sku": {{ product.selected_or_first_available_variant.sku | json }},
  "brand": {
    "@type": "Brand",
    "name": {{ product.vendor | default: shop.name | json }}
  },
  "offers": {
    "@type": "Offer",
    "url": {{ shop.url | append: product.url | json }},
    "price": {{ product.price | divided_by: 100.0 | json }},
    "priceCurrency": {{ shop.currency | json }},
    "availability": "{% if product.available %}https://schema.org/InStock{% else %}https://schema.org/OutOfStock{% endif %}",
    "itemCondition": "https://schema.org/NewCondition"
  }
}
</script>`;

/**
 * Canonical Organization JSON-LD snippet for the homepage. Pulls shop name,
 * URL, logo, and social links from Shopify's globals.
 */
const ORGANIZATION_JSONLD_LIQUID = `{%- comment -%}
  GEO-audit snippet: renders schema.org/Organization JSON-LD on every page.
  Place inside layout/theme.liquid <head>.
{%- endcomment -%}
{% if template contains 'index' or request.path == '/' %}
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": {{ shop.name | json }},
  "url": {{ shop.url | json }},
  "logo": {{ "logo.png" | asset_url | prepend: "https:" | json }},
  "sameAs": [
    {%- if settings.social_facebook_link != blank -%}{{ settings.social_facebook_link | json }},{%- endif -%}
    {%- if settings.social_instagram_link != blank -%}{{ settings.social_instagram_link | json }},{%- endif -%}
    {%- if settings.social_twitter_link != blank -%}{{ settings.social_twitter_link | json }},{%- endif -%}
    {%- if settings.social_tiktok_link != blank -%}{{ settings.social_tiktok_link | json }},{%- endif -%}
    {%- if settings.social_youtube_link != blank -%}{{ settings.social_youtube_link | json }}{%- endif -%}
  ]
}
</script>
{% endif %}`;

/**
 * robots.txt.liquid template allowing all major AI crawlers. Overrides
 * Shopify's auto-generated robots.txt when placed at templates/robots.txt.liquid.
 * Reference: https://shopify.dev/docs/storefronts/themes/seo/robots-txt
 */
const ROBOTS_TXT_LIQUID_ALLOW_AI = `# robots.txt — allows AI crawlers (added by GEO audit)
# Shopify's default rules for other bots preserved below.
{% for group in robots.default_groups %}
{{- group.user_agent }}
  {%- for rule in group.rules -%}
  {{ rule }}
  {%- endfor -%}
  {%- if group.sitemap != blank -%}
  {{ group.sitemap }}
  {%- endif %}
{% endfor %}

# Explicit allows for AI crawlers — keep these after Shopify's defaults.
User-agent: GPTBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: anthropic-ai
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Perplexity-User
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: CCBot
Allow: /
`;

/**
 * llms.txt template — renders the Markdown inventory AI crawlers look for.
 * Reference: https://llmstxt.org
 * Deployed as templates/llms.txt.liquid + a page "llms.txt" pointing at it.
 */
const LLMS_TXT_LIQUID = `# {{ shop.name }}

> {{ shop.description | default: shop.name }}

## Collections
{% for collection in collections %}{% if collection.products_count > 0 %}
- [{{ collection.title }}]({{ shop.url }}{{ collection.url }}): {{ collection.description | strip_html | truncatewords: 30 }}{% endif %}{% endfor %}

## Featured Products
{% for product in collections.frontpage.products limit: 20 %}
- [{{ product.title }}]({{ shop.url }}{{ product.url }}): {{ product.description | strip_html | truncatewords: 25 }} — {{ product.price | money }}
{% endfor %}

## Policies
{% if shop.privacy_policy %}- [Privacy]({{ shop.url }}{{ shop.privacy_policy.url }}){% endif %}
{% if shop.refund_policy %}- [Returns]({{ shop.url }}{{ shop.refund_policy.url }}){% endif %}
{% if shop.terms_of_service %}- [Terms]({{ shop.url }}{{ shop.terms_of_service.url }}){% endif %}
`;

// ─── Curated SEO app directory (for alternatives + conflict handling) ──────

const SEO_APP_URLS: Record<string, string> = {
  "JSON-LD for SEO": "https://apps.shopify.com/json-ld-for-seo",
  "Schema Plus": "https://apps.shopify.com/schema-plus-for-seo",
  "Smart SEO": "https://apps.shopify.com/smart-seo",
  "Yoast for Shopify": "https://apps.shopify.com/yoast",
  "TinyIMG SEO": "https://apps.shopify.com/tiny-seo-speed-image-optimizer",
  "SEO Manager": "https://apps.shopify.com/seo-manager",
  "Plug in SEO": "https://apps.shopify.com/plug-in-seo",
};

function shopifyAppAlternative(
  appName: string,
  configSteps: string[],
  verifySignal: string,
): Remediation {
  return {
    kind: "shopify-app-install",
    effort: "S",
    impact: "high",
    steps: [
      {
        kind: "app-install",
        appName,
        appStoreUrl:
          SEO_APP_URLS[appName] || "https://apps.shopify.com/",
        configSteps,
      },
    ],
    verify: { method: "re-audit", signal: verifySignal },
  };
}

// ─── Builders, one per Intent ───────────────────────────────────────────────

const unblockAiCrawlers: RemediationBuilder = () => ({
  kind: "shopify-admin-setting",
  effort: "S",
  impact: "high",
  steps: [
    {
      kind: "admin-path",
      path: "/admin/settings/preferences",
      setting: "Enable AI crawlers (robots.txt)",
      instructions:
        "In Shopify Admin → Settings → Customer privacy → scroll to 'Crawlers and bots' → toggle 'Allow AI search engines to access your store' ON. This removes the Disallow rules for GPTBot, ChatGPT-User, ClaudeBot, anthropic-ai, PerplexityBot, Google-Extended, and CCBot so these crawlers can index your catalog and cite you in AI answers.",
    },
  ],
  verify: {
    method: "re-audit",
    signal: "robots.txt no longer disallows AI bots",
  },
  alternatives: [
    {
      kind: "shopify-theme-edit",
      effort: "S",
      impact: "high",
      steps: [
        {
          kind: "theme-file-create",
          file: "templates/robots.txt.liquid",
          content: ROBOTS_TXT_LIQUID_ALLOW_AI,
        },
      ],
      verify: {
        method: "re-audit",
        signal: "robots.txt allows AI bots on re-fetch",
      },
    },
  ],
});

const publishLlmsTxt: RemediationBuilder = () => ({
  kind: "shopify-app-install",
  effort: "S",
  impact: "medium",
  steps: [
    {
      kind: "app-install",
      appName: "LLMs.txt Generator for GEO",
      appStoreUrl:
        "https://apps.shopify.com/llms-txt-generator-for-geo",
      configSteps: [
        "Install the app from the Shopify App Store",
        "Open the app from your admin sidebar",
        "Click 'Generate & publish' to create your /llms.txt",
        "Enable auto-refresh (daily) so updates stay fresh",
        "Verify /llms.txt returns 200 by visiting yourstore.com/llms.txt",
      ],
    },
  ],
  verify: {
    method: "re-audit",
    signal: "/llms.txt returns 200 with non-empty body",
  },
  alternatives: [
    {
      kind: "shopify-theme-edit",
      effort: "M",
      impact: "medium",
      steps: [
        {
          kind: "theme-file-create",
          file: "templates/llms.txt.liquid",
          content: LLMS_TXT_LIQUID,
        },
        {
          kind: "admin-path",
          path: "/admin/pages",
          setting: "Create page 'llms.txt'",
          instructions:
            "Create a new page titled 'llms.txt' with the template set to 'llms.txt' so the route resolves correctly. Shopify will serve the rendered Liquid at /pages/llms-txt; add a redirect from /llms.txt to /pages/llms-txt via Admin → Online Store → Navigation → URL redirects.",
        },
      ],
      verify: {
        method: "re-audit",
        signal: "/llms.txt returns 200 with non-empty body",
      },
    },
  ],
});

const addProductSchema: RemediationBuilder = (ctx) => {
  // Conflict: if an SEO app already injects Product schema, don't duplicate —
  // recommend configuring that app instead.
  const detectedApps = ctx.audit?.platformContext.seoAppsDetected ?? [];
  if (detectedApps.length > 0) {
    const app = detectedApps[0];
    return shopifyAppAlternative(
      app,
      [
        `Open ${app} in your Shopify admin`,
        "Navigate to Structured Data / Schema / JSON-LD settings",
        "Enable Product schema for all product pages",
        "Save. The app injects schema on every product page automatically.",
      ],
      "Product schema with offers.price present on sampled product pages",
    );
  }

  // No conflict — inject via the theme. Theme file path depends on whether
  // the store is on a modern (OS 2.0) or vintage theme.
  const vintage = ctx.audit?.platformContext.themeFamily === "vintage";
  const injectFile = vintage
    ? "templates/product.liquid"
    : "sections/main-product.liquid";

  return {
    kind: "shopify-theme-edit",
    effort: "M",
    impact: "high",
    steps: [
      {
        kind: "theme-file-create",
        file: "snippets/json-ld-product.liquid",
        content: PRODUCT_JSONLD_LIQUID,
      },
      {
        kind: "theme-file-append",
        file: injectFile,
        location: "head",
        snippet: "{% render 'json-ld-product' %}",
      },
    ],
    verify: {
      method: "re-audit",
      signal: "Product schema with offers.price on sampled product pages",
    },
    alternatives: [
      shopifyAppAlternative(
        "JSON-LD for SEO",
        [
          "Install JSON-LD for SEO from the Shopify App Store",
          "Open the app; Product schema is enabled by default",
          "Save settings — no theme edits required",
        ],
        "Product schema with offers.price on sampled product pages",
      ),
    ],
  };
};

const addOrganizationSchema: RemediationBuilder = () => ({
  kind: "shopify-theme-edit",
  effort: "S",
  impact: "medium",
  steps: [
    {
      kind: "theme-file-create",
      file: "snippets/json-ld-organization.liquid",
      content: ORGANIZATION_JSONLD_LIQUID,
    },
    {
      kind: "theme-file-append",
      file: "layout/theme.liquid",
      location: "head",
      snippet: "{% render 'json-ld-organization' %}",
    },
  ],
  verify: {
    method: "re-audit",
    signal: "Organization JSON-LD present on homepage",
  },
  alternatives: [
    shopifyAppAlternative(
      "Smart SEO",
      [
        "Install Smart SEO from the Shopify App Store",
        "Open app → Structured Data",
        "Enable Organization / WebSite schema",
        "Fill in your logo URL and social profile links",
      ],
      "Organization JSON-LD present on homepage",
    ),
  ],
});

const refreshStaleContent: RemediationBuilder = (ctx) => {
  // Prioritize: top-N products by catalog size as a sales proxy (the real
  // fix agent will swap this for actual order counts via Admin API).
  const count = Math.min(50, Math.max(10, ctx.aeo.topProducts.length));
  return {
    kind: "shopify-bulk-product-update",
    effort: "L",
    impact: "medium",
    steps: [
      {
        kind: "product-bulk-refresh",
        strategy: "top-N-by-sales",
        count,
        refreshFields: ["body_html"],
        brief:
          "Refresh product descriptions: add a '2026-updated' line, reinforce current materials / sizing / use-case callouts, and append a 2-sentence FAQ block answering the single most-asked question from recent reviews. Do NOT touch SEO title or handle.",
      },
    ],
    verify: {
      method: "re-audit",
      signal: "newest sitemap lastmod < 30 days",
    },
  };
};

// ─── Strategy-only intents (require human judgment; agent skips them) ──────

const improveCitationContent: RemediationBuilder = () =>
  strategyOnly(
    "Publish original research: one benchmark study, comparison table, or stat-block FAQ that AI engines can cite. Aim for formats they already link to: a table of data points, a sourced methodology note, and a TL;DR the model can lift.",
  );

const buildBrandVisibility: RemediationBuilder = () =>
  strategyOnly(
    "Get listed on review sites (G2 / Trustpilot / Capterra if relevant) and publish guest posts on 2-3 authoritative publications in your category. AI models over-weight third-party mentions when deciding which brands to surface.",
  );

const outrankCompetitor: RemediationBuilder = (ctx) => {
  const top = ctx.report.competitors[0];
  if (!top) return strategyOnly("No competitor dominance detected.");
  return strategyOnly(
    `Competitor "${top.name}" is mentioned ${top.mentionCount}× vs your brand. Study their top-cited pages — extract their passage structure (headline + stat + example), then match it with your own original data and point of view on the same queries.`,
  );
};

const balanceLlmVisibility: RemediationBuilder = (ctx) => {
  const worst = [...ctx.report.perLLM].sort((a, b) => a.score - b.score)[0];
  if (!worst) return strategyOnly("No per-LLM variance detected.");
  return strategyOnly(
    `${worst.provider} underweights your brand (${worst.score}%). Each engine sources differently — investigate what sites ${worst.provider} cites for your category (Reddit, industry publications, review sites) and secure placements there.`,
  );
};

const improveSentiment: RemediationBuilder = () =>
  strategyOnly(
    "AI models surfaced negative framing when mentioning your brand. Audit recent review sites and forums for complaints; address them publicly; publish rebuttal / update posts on the specific issues so fresh, positive content outranks old negatives.",
  );

const ownDiscoveryQueries: RemediationBuilder = (ctx) => {
  const categories = ctx.aeo.productTypes.slice(0, 3);
  const list = categories.length > 0 ? categories.join(", ") : "your top categories";
  return strategyOnly(
    `You're invisible on unbranded "best X" queries. Create pillar content (buying guides, listicles, expert commentary) for: ${list}. Include your own POV / data — AI models prefer sources with original analysis over syndicated copy.`,
  );
};

// ─── The adapter ────────────────────────────────────────────────────────────

export const shopifyAdapter: PlatformAdapter = {
  platform: "shopify",
  build: {
    "unblock-ai-crawlers": unblockAiCrawlers,
    "publish-llms-txt": publishLlmsTxt,
    "add-product-schema": addProductSchema,
    "add-organization-schema": addOrganizationSchema,
    "refresh-stale-content": refreshStaleContent,
    "improve-citation-content": improveCitationContent,
    "build-brand-visibility": buildBrandVisibility,
    "outrank-competitor": outrankCompetitor,
    "balance-llm-visibility": balanceLlmVisibility,
    "improve-sentiment": improveSentiment,
    "own-discovery-queries": ownDiscoveryQueries,
  },
};

// ─── Fallback for unknown platforms ─────────────────────────────────────────
// For non-Shopify (WordPress, Webflow, Framer, custom stacks, SaaS sites)
// we can't auto-apply via API yet. But we CAN hand the user a ready-to-paste
// snippet + plain instructions. These recs are marked kind: "manual" so the
// fix agent skips them, but the UI still shows the snippet with a copy button.

const GENERIC_ROBOTS_ALLOW_AI = `# Append to your existing robots.txt at your site root.
# Allows major AI crawlers to index + cite your content.

User-agent: GPTBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: anthropic-ai
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Perplexity-User
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: CCBot
Allow: /
`;

const GENERIC_ORGANIZATION_JSONLD = `<!-- Paste inside <head> of every page (best placed in your base layout / theme header) -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "YOUR_BRAND_NAME",
  "url": "https://YOUR_DOMAIN",
  "logo": "https://YOUR_DOMAIN/logo.png",
  "sameAs": [
    "https://twitter.com/YOUR_HANDLE",
    "https://www.linkedin.com/company/YOUR_COMPANY",
    "https://www.facebook.com/YOUR_PAGE"
  ],
  "description": "A short sentence describing what your business does."
}
</script>`;

const GENERIC_LLMS_TXT_TEMPLATE = (brandName: string, domain: string, topics: string[]) =>
  `# ${brandName}

> Short one-line summary of what ${brandName} does.

## Key pages
- [Homepage](https://${domain}): primary landing page + value proposition
- [About](https://${domain}/about): company story, mission, team
- [Pricing](https://${domain}/pricing): plans and pricing tiers
${topics
  .slice(0, 8)
  .map((t) => `- [${t}](https://${domain}/): ${t} — brief description`)
  .join("\n")}

## Resources
- [Blog](https://${domain}/blog)
- [Documentation](https://${domain}/docs)
`;

export const fallbackAdapter: PlatformAdapter = {
  platform: "unknown",
  build: {
    "unblock-ai-crawlers": () => ({
      kind: "manual",
      effort: "S",
      impact: "high",
      steps: [
        {
          kind: "content-edit",
          targetUrls: ["/robots.txt"],
          brief:
            "Edit your /robots.txt to remove any `Disallow: /` rules under AI-crawler user-agents. Append the block below to explicitly allow them. Robots.txt lives at your site root — edit it in your CMS / hosting provider / static file system.",
        },
        {
          kind: "theme-file-create",
          file: "robots.txt (site root)",
          content: GENERIC_ROBOTS_ALLOW_AI,
        },
      ],
      verify: {
        method: "re-audit",
        signal: "robots.txt no longer disallows AI bots",
      },
    }),

    "publish-llms-txt": (ctx) => ({
      kind: "manual",
      effort: "S",
      impact: "medium",
      steps: [
        {
          kind: "theme-file-create",
          file: "llms.txt (site root)",
          content: GENERIC_LLMS_TXT_TEMPLATE(
            ctx.aeo.brandName,
            ctx.aeo.domain,
            ctx.aeo.productTypes,
          ),
        },
        {
          kind: "content-edit",
          targetUrls: [`https://${ctx.aeo.domain}/llms.txt`],
          brief:
            "Upload the above as /llms.txt at your site root. On WordPress: add via a plugin like 'Add File to Root' or via FTP. On Webflow/Framer: not directly supported — use a reverse proxy or redirect rule. On custom stacks: add to your public/static directory.",
        },
      ],
      verify: {
        method: "re-audit",
        signal: "/llms.txt returns 200 with non-empty body",
      },
    }),

    "add-organization-schema": () => ({
      kind: "manual",
      effort: "S",
      impact: "medium",
      steps: [
        {
          kind: "theme-file-append",
          file: "<head> of every page (site-wide template / layout)",
          location: "head",
          snippet: GENERIC_ORGANIZATION_JSONLD,
        },
        {
          kind: "content-edit",
          targetUrls: [],
          brief:
            "Replace YOUR_BRAND_NAME, YOUR_DOMAIN, social URLs, and description with your real values. On WordPress: use a header-injection plugin (Insert Headers and Footers) or edit your theme's header.php. On Next.js/React: add inside <Head> in layout.tsx or _document.tsx. On Webflow: Site Settings → Custom Code → Head.",
        },
      ],
      verify: {
        method: "re-audit",
        signal: "Organization JSON-LD present on homepage",
      },
    }),

    "add-product-schema": () =>
      strategyOnly(
        "Product schema is most relevant for e-commerce stores. If you sell products, add Product JSON-LD to each product page with name, image, offers.price, offers.priceCurrency, and offers.availability. For SaaS / services, use SoftwareApplication or Service schema instead.",
      ),

    "refresh-stale-content": (ctx) =>
      strategyOnly(
        `Your key pages haven't been updated in a while. Refresh the homepage, ${ctx.aeo.productTypes
          .slice(0, 3)
          .join(" / ")} pages, and about page with current dates, fresh examples, and a visible 'last updated' line. AI engines prefer recent sources.`,
      ),

    "improve-citation-content": improveCitationContent,
    "build-brand-visibility": buildBrandVisibility,
    "outrank-competitor": outrankCompetitor,
    "balance-llm-visibility": balanceLlmVisibility,
    "improve-sentiment": improveSentiment,
    "own-discovery-queries": ownDiscoveryQueries,
  },
};
