export interface CrawledPage {
  url: string;
  title: string;
  description: string;
  ogSiteName: string;
  jsonLdOrg: { name?: string; alternateName?: string | string[] } | null;
  text: string;
  links: string[];
}

export interface SiteProfile {
  url: string;
  domain: string;
  siteName: string;
  brandAliases: string[]; // sub-brands, parent company, alternate names
  description: string;
  content: string;
  pages: CrawledPage[];
}

export const QUESTION_CATEGORIES = [
  "discovery",
  "branded",
  "comparison",
  "alternatives",
  "use-case",
] as const;

export type QuestionCategory = (typeof QUESTION_CATEGORIES)[number];

export const PERSONAS = [
  "budget",
  "quality-seeker",
  "eco-conscious",
  "expert",
  "gift-buyer",
] as const;
export type Persona = (typeof PERSONAS)[number];

export const JOURNEY_STAGES = [
  "awareness",
  "consideration",
  "evaluation",
  "purchase",
] as const;
export type JourneyStage = (typeof JOURNEY_STAGES)[number];

export interface GeneratedQuestion {
  question: string;
  category: QuestionCategory;
  persona?: Persona;
  stage?: JourneyStage;
}

export type RecommendationSeverity = "P0" | "P1" | "P2";
export type RecommendationCategory =
  | "technical"
  | "content"
  | "visibility"
  | "authority";

// ─── Platform + intent types ─────────────────────────────────────────────────
// Platform-agnostic identifiers that allow the rule engine to emit "what"
// needs to change without knowing "how" to change it on the active platform.
// Platform adapters translate intents into typed remediations.

export type Platform = "shopify" | "woocommerce" | "custom" | "unknown";

export type Intent =
  // Technical intents — executable by an agent
  | "unblock-ai-crawlers"
  | "publish-llms-txt"
  | "add-product-schema"
  | "add-organization-schema"
  | "refresh-stale-content"
  // Strategy intents — require human judgment
  | "improve-citation-content"
  | "build-brand-visibility"
  | "outrank-competitor"
  | "balance-llm-visibility"
  | "improve-sentiment"
  | "own-discovery-queries";

export type RemediationKind =
  // Shopify
  | "shopify-admin-setting"
  | "shopify-theme-edit"
  | "shopify-app-install"
  | "shopify-bulk-product-update"
  // WordPress / WooCommerce — shape-only, no implementation yet
  | "wp-plugin-install"
  | "wp-plugin-config"
  | "wp-theme-edit"
  | "wp-bulk-product-update"
  // Platform-agnostic fallbacks
  | "strategy-only"
  | "manual";

export type EffortSize = "S" | "M" | "L";
export type Impact = "low" | "medium" | "high";

export type RemediationStep =
  | { kind: "admin-path"; path: string; setting: string; instructions: string }
  | { kind: "theme-file-create"; file: string; content: string }
  | {
      kind: "theme-file-edit";
      file: string;
      find: string;
      replace: string;
      reason: string;
    }
  | {
      kind: "theme-file-append";
      file: string;
      location: "head" | "body-end" | "above-closing-head";
      snippet: string;
    }
  | {
      kind: "app-install";
      appName: string;
      appStoreUrl: string;
      configSteps: string[];
    }
  | {
      kind: "product-bulk-refresh";
      strategy: "top-N-by-sales" | "stale-only";
      count: number;
      refreshFields: string[];
      brief: string;
    }
  | { kind: "content-edit"; targetUrls: string[]; brief: string }
  | {
      kind: "plugin-install";
      pluginSlug: string;
      pluginName: string;
      configSteps: string[];
    };

export interface Remediation {
  kind: RemediationKind;
  effort: EffortSize;
  impact: Impact;
  steps: RemediationStep[];
  verify: { method: "re-audit" | "manual"; signal: string };
  alternatives?: Remediation[];
}

export interface Recommendation {
  id: string;
  title: string;
  severity: RecommendationSeverity;
  category: RecommendationCategory;
  evidence: string;
  action: string; // human-readable Claude-personalized sentence
  intent: Intent; // platform-free; drives adapter lookup
  remediation: Remediation; // machine-readable; deterministic from library
}

export interface RobotsAccess {
  bot: string;
  allowed: boolean;
  disallowedPaths?: string[];
}

export interface SchemaNode {
  type: string;
  fields: string[]; // top-level keys present
  missingRequired: string[]; // required-for-rich-results fields absent
}

export interface SchemaSnapshot {
  url: string;
  /** Legacy flat list — kept for back-compat with older JSON rows. */
  types: string[];
  /** Full per-node detail used by completeness checks. */
  nodes: SchemaNode[];
}

export interface PageSignals {
  url: string;
  status: number;
  metaDescription: {
    present: boolean;
    length: number;
    inRange: boolean; // 50–160 chars
  };
  canonical: { present: boolean; url: string | null; selfChain: boolean };
  openGraph: {
    title: boolean;
    description: boolean;
    image: boolean;
    complete: boolean; // all three present
  };
  h1Count: number;
  /**
   * Fraction of expected server-rendered content visible to a no-JS crawler.
   * 1.0 = body > 500 chars AND contains the product/page name. 0 = skeleton.
   */
  ssrScore: number;
}

export interface PlatformContext {
  themeFamily:
    | "dawn"
    | "refresh"
    | "vintage"
    | "hydrogen"
    | "custom"
    | "unknown";
  seoAppsDetected: string[];
  duplicateSchemaRisk: boolean;
}

export interface TechnicalAudit {
  checkedAt: string;
  robots: {
    fetched: boolean;
    access: RobotsAccess[];
  };
  llmsTxt: {
    present: boolean;
    bytes: number;
    url: string;
  };
  /** Aggregated schema snapshots — one per sampled URL. */
  schema: SchemaSnapshot[];
  /** Per-page signals aggregated across sampled URLs. */
  pages: PageSignals[];
  sitemapLastmod: string | null;
  freshnessDays: number | null;
  aboutPageHeadings: { h1: number; h2: number; h3: number } | null;
  platformContext: PlatformContext;
}

export interface LLMResponse {
  provider: "chatgpt" | "gemini" | "perplexity";
  question: string;
  answer: string;
  latencyMs: number;
  error?: string;
  sourceCitations?: string[]; // URLs returned by Perplexity's citations field
}

export interface Citation {
  url: string;
  domain: string;
  position: number; // 1-based position in the citation list
  isTarget: boolean; // whether this citation points to the target site
}

export interface KeywordMatch {
  keyword: string;
  count: number;
  position: "early" | "mid" | "late"; // where in the response it first appears
}

export interface ProviderResult {
  provider: string;
  mentioned: boolean;
  mentionType: "direct" | "contextual" | "none";
  mentionPosition: "early" | "mid" | "late" | "none"; // first 50 words = early, 50-150 = mid, rest = late
  sentiment: "positive" | "neutral" | "negative" | "none";
  keywords: KeywordMatch[];
  citations: Citation[];
  answer: string;
  score: number;
}

export interface QuestionResult {
  question: string;
  category: string;
  results: ProviderResult[];
}

export interface GEOReport {
  url: string;
  siteName: string;
  overallScore: number;
  mentionRate: number; // % of queries where site was mentioned (any provider)
  citationRate: number; // % of mentions that included a citation/link
  avgMentionPosition: "early" | "mid" | "late" | "none";
  sentimentBreakdown: {
    positive: number;
    neutral: number;
    negative: number;
  };
  perLLM: {
    provider: string;
    score: number;
    mentionCount: number;
    citationCount: number;
    avgPosition: "early" | "mid" | "late" | "none";
  }[];
  perQuestion: QuestionResult[];
  competitors: {
    name: string;
    mentionCount: number;
    citationCount: number;
  }[];
  recommendations: Recommendation[];
  technicalAudit?: TechnicalAudit;
}

export type SSEEvent =
  | {
      type: "status";
      phase: "crawling" | "generating" | "querying" | "analyzing";
      message: string;
    }
  | { type: "progress"; phase: string; current: number; total: number }
  | { type: "question"; question: string; category: string }
  | { type: "result"; question: string; provider: string; mentioned: boolean }
  | { type: "report"; data: GEOReport }
  | { type: "run_started"; reportId: string }
  | { type: "error"; message: string };
