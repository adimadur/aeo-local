import {
  SiteProfile,
  LLMResponse,
  GeneratedQuestion,
  GEOReport,
  QuestionResult,
  ProviderResult,
  Citation,
  KeywordMatch,
  Recommendation,
  RecommendationSeverity,
  RecommendationCategory,
  TechnicalAudit,
  Intent,
  Platform,
} from "./types";
import type { AEOProfile } from "./crawler";
import { parseLLMJson } from "./parse-llm-json";
import { pMap } from "./pmap";
import { logError } from "./error-log";
import { shopifyAdapter, fallbackAdapter } from "./platforms/shopify-fixes";
import type {
  AdapterContext,
  PlatformAdapter,
} from "./platforms/types";
import { createBedrockClient, BEDROCK_MODELS } from "./ai-clients/bedrock";

const anthropic = createBedrockClient();

/**
 * Remove TLD(s) from a domain name.
 * "thehouseofrare.com" → "thehouseofrare"
 * "brand.co.uk" → "brand"
 */
function extractDomainBase(domain: string): string {
  const parts = domain.split(".");
  if (parts.length <= 2) return parts[0];
  const sld = parts[parts.length - 2];
  if (["co", "com", "org", "ac", "gov", "net", "edu"].includes(sld)) {
    return parts.slice(0, -2).join(".");
  }
  return parts.slice(0, -1).join(".");
}

// --- Citation extraction ---

function extractCitations(
  answer: string,
  targetDomain: string,
  sourceCitations?: string[]
): Citation[] {
  const citations: Citation[] = [];
  const seen = new Set<string>();

  // Source 1: Perplexity's separate citations array (these are NOT in the text)
  if (sourceCitations && sourceCitations.length > 0) {
    for (const rawUrl of sourceCitations) {
      const url = rawUrl.replace(/[.,;:!?)]+$/, "");
      if (seen.has(url)) continue;
      seen.add(url);

      let domain = "";
      try {
        domain = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        continue;
      }

      citations.push({
        url,
        domain,
        position: citations.length + 1,
        isTarget: domain.includes(targetDomain) || targetDomain.includes(domain),
      });
    }
  }

  // Source 2: URLs found inline in the text (ChatGPT sometimes does this)
  const urlRegex = /https?:\/\/[^\s)\]>,'"]+/gi;
  const matches = answer.match(urlRegex) || [];

  for (const rawUrl of matches) {
    const url = rawUrl.replace(/[.,;:!?)]+$/, "");
    if (seen.has(url)) continue;
    seen.add(url);

    let domain = "";
    try {
      domain = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }

    citations.push({
      url,
      domain,
      position: citations.length + 1,
      isTarget: domain.includes(targetDomain) || targetDomain.includes(domain),
    });
  }

  return citations;
}

// --- Keyword matching ---

function extractKeywords(
  answer: string,
  domain: string,
  siteName: string
): KeywordMatch[] {
  const keywords: KeywordMatch[] = [];
  const lowerAnswer = answer.toLowerCase();
  const words = answer.split(/\s+/);
  const totalWords = words.length;

  function getPosition(firstIndex: number): "early" | "mid" | "late" {
    if (firstIndex < 50) return "early";
    if (firstIndex < 150) return "mid";
    return "late";
  }

  // Check domain
  const domainLower = domain.toLowerCase();
  if (lowerAnswer.includes(domainLower)) {
    const wordIndex = words.findIndex((w) =>
      w.toLowerCase().includes(domainLower)
    );
    const count = (lowerAnswer.match(new RegExp(domainLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")) || []).length;
    keywords.push({
      keyword: domain,
      count,
      position: getPosition(wordIndex >= 0 ? wordIndex : totalWords),
    });
  }

  // Check site name (if different from domain and long enough)
  const nameLower = siteName.toLowerCase();
  if (nameLower.length > 2 && nameLower !== domainLower && lowerAnswer.includes(nameLower)) {
    const wordIndex = words.findIndex((w) =>
      w.toLowerCase().includes(nameLower)
    );
    const escapedName = nameLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const count = (lowerAnswer.match(new RegExp(escapedName, "gi")) || []).length;
    keywords.push({
      keyword: siteName,
      count,
      position: getPosition(wordIndex >= 0 ? wordIndex : totalWords),
    });
  }

  return keywords;
}

// --- Mention position ---

export function detectMentionPosition(
  answer: string,
  domain: string,
  siteName: string,
  aliases: string[] = [],
): "early" | "mid" | "late" | "none" {
  const lowerAnswer = answer.toLowerCase();
  const words = lowerAnswer.split(/\s+/);

  const needles: string[] = [];
  if (domain) needles.push(domain.toLowerCase());
  if (siteName && siteName.length > 2) needles.push(siteName.toLowerCase());
  for (const a of aliases) {
    const lower = a?.toLowerCase().trim();
    if (lower && lower.length >= 2) needles.push(lower);
  }

  let firstWordIndex = -1;

  for (let i = 0; i < words.length; i++) {
    for (const n of needles) {
      if (
        words[i].includes(n) ||
        words.slice(i, i + n.split(/\s+/).length).join(" ").includes(n)
      ) {
        firstWordIndex = i;
        break;
      }
    }
    if (firstWordIndex !== -1) break;
  }

  if (firstWordIndex === -1) return "none";
  if (firstWordIndex < 50) return "early";
  if (firstWordIndex < 150) return "mid";
  return "late";
}

// --- Direct mention detection ---

export function detectDirectMention(
  answer: string,
  domain: string,
  siteName: string,
  aliases: string[] = [],
): "direct" | "none" {
  const lowerAnswer = answer.toLowerCase();

  if (domain && lowerAnswer.includes(domain.toLowerCase())) return "direct";
  if (siteName.length > 2 && lowerAnswer.includes(siteName.toLowerCase()))
    return "direct";
  for (const a of aliases) {
    const lower = a?.toLowerCase().trim();
    if (lower && lower.length >= 2 && lowerAnswer.includes(lower)) return "direct";
  }
  return "none";
}

// --- Contextual mention + sentiment detection (batched Claude call) ---

interface AnalysisResult {
  contextual: boolean;
  sentiment: "positive" | "neutral" | "negative";
  brandsFound: string[];
}

export interface BatchItem {
  questionIndex: number;
  answers: { provider: string; answer: string }[];
}

const ANALYSIS_BATCH_SIZE = 5;
const ANALYSIS_CONCURRENCY = 5;

export interface AnalyzeCtx {
  reportId?: string | null;
  brandId?: string | null;
}

export async function analyzeBatch(
  batch: BatchItem[],
  siteProfile: SiteProfile,
  ctx?: AnalyzeCtx,
): Promise<Map<number, Map<string, AnalysisResult>>> {
  const userText = batch
    .map((item) => {
      const answers = item.answers
        .map((a) => `--- ${a.provider} ---\n${a.answer}`)
        .join("\n\n");
      return `[Q${item.questionIndex}]\n${answers}`;
    })
    .join("\n\n=====\n\n");

  let response;
  try {
    response = await anthropic.messages.create({
    model: BEDROCK_MODELS.haiku45,
    max_tokens: 3000,
    system: [
      {
        type: "text",
        text: `You analyze AI chatbot responses about a specific website. The input is a batch of question groups; each group "[Q<index>]" contains responses from multiple providers (chatgpt, gemini, perplexity), separated by "--- <provider> ---" headers. Groups are separated by "=====".

For EACH provider response in EACH question group, determine:

1. "contextual": Return true ONLY if the response describes a UNIQUELY IDENTIFYING characteristic of "${siteProfile.siteName}" — a specific founder, signature product, distinctive feature, founding year, headquarters, or any concrete detail specific enough that a knowledgeable reader would recognize the brand WITHOUT its name being printed. Examples of what counts as contextual:
   - "the Bangalore-based discount broker founded in 2010 that pioneered zero-commission delivery trades" → describes Zerodha specifically → contextual: true
   - "the fintech that started as a mutual-fund-only app in 2017" → describes Groww specifically → contextual: true

   Examples of what is NOT contextual (return false):
   - The response just LISTS competitors in the same category without describing "${siteProfile.siteName}" itself.
   - The response gives a generic category overview ("trading platforms in India offer features like...") without uniquely identifying "${siteProfile.siteName}".
   - The response mentions other brands and discusses fees / features / safety in general terms.

   Default to false when in doubt. "Answer is about the broader category" is NOT enough — there must be a description that points at THIS brand specifically.

2. "sentiment": If the site IS mentioned (directly by name or via a true contextual description per rule 1 above), what is the sentiment? "positive" (recommended/praised), "neutral" (just listed/mentioned), "negative" (criticized/warned against). If not mentioned at all, use "neutral".

3. "brandsFound": Every other brand, company, product, or tool name mentioned in this response. Do NOT include "${siteProfile.siteName}" itself. Include every distinct brand even if mentioned once.

Site: ${siteProfile.siteName} (${siteProfile.url})
Description: ${siteProfile.description}

Output format: a single JSON object keyed by question index (e.g. "0", "12"), whose value is an object keyed by provider name (chatgpt/gemini/perplexity) mapping to {"contextual": boolean, "sentiment": "positive"|"neutral"|"negative", "brandsFound": ["Brand1", "Brand2"]}. Include every question index and every provider that appears in the input. Do NOT wrap in markdown code fences. Only JSON, no other text.`,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [
      {
        role: "user",
        content: `Analyze this batch:\n\n${userText}`,
      },
    ],
    });
  } catch (err) {
    await logError({
      phase: "analysis",
      err,
      provider: "claude",
      reportId: ctx?.reportId,
      brandId: ctx?.brandId,
      context: {
        batchSize: batch.length,
        questionIndices: batch.map((b) => b.questionIndex),
      },
    });
    return new Map();
  }

  const rawText =
    response.content[0].type === "text" ? response.content[0].text : "{}";
  const parsed: Record<string, Record<string, AnalysisResult>> = parseLLMJson(
    rawText,
    {},
  );

  const result = new Map<number, Map<string, AnalysisResult>>();
  for (const [qIdxStr, providerMap] of Object.entries(parsed)) {
    const qIdx = parseInt(qIdxStr, 10);
    if (Number.isNaN(qIdx) || !providerMap || typeof providerMap !== "object") {
      continue;
    }
    result.set(qIdx, new Map(Object.entries(providerMap)));
  }
  return result;
}

// --- Competitor detection (enhanced with citations) ---

async function detectCompetitors(
  allResponses: LLMResponse[],
  siteProfile: SiteProfile
): Promise<{ name: string; mentionCount: number; citationCount: number }[]> {
  const allAnswers = allResponses
    .filter((r) => !r.error && r.answer)
    .map((r) => r.answer)
    .join("\n\n---\n\n");

  // Also count citation domains across all responses
  const citationDomains = new Map<string, number>();
  for (const r of allResponses) {
    if (r.error || !r.answer) continue;
    const citations = extractCitations(r.answer, siteProfile.domain, r.sourceCitations);
    for (const c of citations) {
      if (!c.isTarget) {
        citationDomains.set(c.domain, (citationDomains.get(c.domain) || 0) + 1);
      }
    }
  }

  const response = await anthropic.messages.create({
    model: BEDROCK_MODELS.sonnet4,
    max_tokens: 1000,
    messages: [
      {
        role: "user",
        content: `From these AI chatbot responses, extract the TOP 10 brand names, product names, and website names that are mentioned as competitors or alternatives in the same space as "${siteProfile.siteName}" (${siteProfile.domain}).

Do NOT include "${siteProfile.siteName}" itself.
Return ONLY the top 10 most mentioned. Do NOT wrap in markdown code fences.

Responses:
${allAnswers.slice(0, 8000)}

Respond with a JSON array of objects with "name" (string) and "mentionCount" (number). Sort by mentionCount descending. Maximum 10 items. Only JSON, no other text.`,
      },
    ],
  });

  const rawText =
    response.content[0].type === "text" ? response.content[0].text : "[]";

  const competitors: { name: string; mentionCount: number }[] = parseLLMJson(rawText, []);

  console.log(`[competitor-detection] Found ${competitors.length} competitors:`, competitors.map(c => c.name));

  // Enrich with citation counts
  return competitors.map((c) => {
    const nameLower = c.name.toLowerCase().replace(/\s+/g, "");
    let citationCount = 0;
    for (const [domain, count] of citationDomains) {
      if (domain.includes(nameLower) || nameLower.includes(domain.replace(/\..+$/, ""))) {
        citationCount += count;
      }
    }
    return { ...c, citationCount };
  });
}

// --- Recommendations ----------------------------------------------------
// Two-stage pipeline:
//   1. Deterministic rules fire from report metrics + technical audit.
//   2. Claude rewrites `action` using brand catalog — no invention allowed.
// Each rec carries id, title, severity, category, evidence, action.

interface RuleContext {
  report: Omit<GEOReport, "recommendations" | "technicalAudit">;
  audit: TechnicalAudit | null;
  aeo: AEOProfile | null;
}

/**
 * A rule returns the diagnostic half of a recommendation — everything
 * except `remediation`, which the platform adapter fills in afterwards.
 * The `intent` field drives the adapter lookup.
 */
type DiagnosticRec = Omit<Recommendation, "remediation">;
type RuleFn = (ctx: RuleContext) => DiagnosticRec | null;

const rules: RuleFn[] = [
  // --- Technical: AI crawler access ---
  ({ audit }) => {
    if (!audit || !audit.robots.fetched) return null;
    const blocked = audit.robots.access.filter((a) => !a.allowed);
    if (blocked.length === 0) return null;
    const names = blocked.map((b) => b.bot).join(", ");
    return {
      id: "robots-blocks-ai",
      intent: "unblock-ai-crawlers",
      title: "Unblock AI crawlers in robots.txt",
      severity: "P0",
      category: "technical",
      evidence: `robots.txt disallows: ${names}`,
      action: `Remove the Disallow rules for ${names} from /robots.txt. These bots power ChatGPT (GPTBot), Claude (ClaudeBot, anthropic-ai), Perplexity (PerplexityBot), and Google AI Overviews (Google-Extended). While blocked, your site cannot be cited.`,
    };
  },

  // --- Technical: llms.txt absence ---
  ({ audit }) => {
    if (!audit) return null;
    if (audit.llmsTxt.present) return null;
    return {
      id: "llms-txt-missing",
      intent: "publish-llms-txt",
      title: "Add an /llms.txt file",
      severity: "P1",
      category: "technical",
      evidence: `No /llms.txt at ${audit.llmsTxt.url}`,
      action:
        "Create a plain-text /llms.txt listing your most important pages (homepage, top product categories, about). It signals to AI crawlers which URLs to prioritize.",
    };
  },

  // --- Technical: Product schema missing or incomplete on product pages ---
  ({ audit }) => {
    if (!audit) return null;
    // Aggregate across all sampled product URLs.
    const productSnaps = audit.schema.filter((s) => /\/products?\//.test(s.url));
    if (productSnaps.length === 0) return null;
    const completeCount = productSnaps.filter((s) =>
      s.nodes.some(
        (n) =>
          (n.type === "Product" || n.type === "ProductGroup") &&
          n.missingRequired.length === 0,
      ),
    ).length;
    const ratio = completeCount / productSnaps.length;
    if (ratio >= 0.6) return null; // enough coverage
    // Surface the most common missing fields for evidence.
    const missing = new Set<string>();
    for (const snap of productSnaps) {
      for (const n of snap.nodes) {
        if (n.type === "Product" || n.type === "ProductGroup") {
          n.missingRequired.forEach((f) => missing.add(f));
        }
      }
    }
    const evidenceDetail =
      missing.size > 0
        ? `missing required fields: ${[...missing].join(", ")}`
        : "no Product schema at all";
    return {
      id: "schema-product-missing",
      intent: "add-product-schema",
      title: "Add Product JSON-LD to product pages",
      severity: "P0",
      category: "technical",
      evidence: `Product schema present on ${completeCount}/${productSnaps.length} sampled products (${evidenceDetail})`,
      action:
        "Add Product JSON-LD with name, image, offers.price, offers.priceCurrency, and offers.availability. Pages with schema are ~1.7× more likely to appear in top-3 AI citations.",
    };
  },

  // --- Technical: Organization schema missing on homepage ---
  ({ audit }) => {
    if (!audit) return null;
    const home = audit.schema[0];
    if (!home) return null;
    const hasOrg = home.nodes.some(
      (n) => n.type === "Organization" && n.missingRequired.length === 0,
    );
    if (hasOrg) return null;
    return {
      id: "schema-organization-missing",
      intent: "add-organization-schema",
      title: "Add Organization schema to the homepage",
      severity: "P1",
      category: "technical",
      evidence: `Homepage types found: ${home.nodes.map((n) => n.type).join(", ") || "none"}`,
      action:
        "Add an Organization JSON-LD block to the homepage with name, url, logo, and sameAs (social URLs). This tells AI search who owns the site and resolves brand-entity ambiguity.",
    };
  },

  // --- Content: sitemap freshness ---
  ({ audit }) => {
    if (!audit || audit.freshnessDays === null) return null;
    if (audit.freshnessDays <= 120) return null;
    return {
      id: "content-stale",
      intent: "refresh-stale-content",
      title: "Refresh product and collection pages",
      severity: "P1",
      category: "content",
      evidence: `Newest sitemap lastmod is ${audit.freshnessDays} days old`,
      action:
        "AI engines prefer recent sources. Refresh the top-selling products' descriptions and add a visible 'updated' date. Target a refresh every 60–90 days.",
    };
  },

  // --- Visibility: named but not linked ---
  ({ report }) => {
    if (report.mentionRate <= 50) return null;
    if (report.citationRate >= 25) return null;
    return {
      id: "citation-gap",
      intent: "improve-citation-content",
      title: "Close the citation gap",
      severity: "P1",
      category: "visibility",
      evidence: `Mention rate ${report.mentionRate}% but citation rate only ${report.citationRate}%`,
      action:
        "You get named but not linked. AI engines cite sources that provide original data. Publish benchmark studies, comparison tables, and stat-block FAQs on your most-mentioned topics.",
    };
  },

  // --- Visibility: low overall mention rate ---
  ({ report }) => {
    if (report.mentionRate >= 30) return null;
    return {
      id: "low-mention-rate",
      intent: "build-brand-visibility",
      title: "Build foundational brand visibility",
      severity: "P0",
      category: "visibility",
      evidence: `Mention rate only ${report.mentionRate}%`,
      action:
        "AI models haven't learned your brand yet. Get listed on review sites (G2, Trustpilot, Capterra), publish guest articles on authoritative industry publications, and secure mentions in comparison articles. Authority signals are the strongest predictor of AI visibility.",
    };
  },

  // --- Authority: competitor dominance ---
  ({ report }) => {
    const top = report.competitors[0];
    if (!top) return null;
    const ownMentions =
      report.perLLM.reduce((sum, l) => sum + l.mentionCount, 0) || 0;
    if (ownMentions === 0) return null;
    if (top.mentionCount < ownMentions * 2) return null;
    return {
      id: "competitor-dominance",
      intent: "outrank-competitor",
      title: `Outrank ${top.name} on shared queries`,
      severity: "P1",
      category: "authority",
      evidence: `${top.name} mentioned ${top.mentionCount}× vs your ${ownMentions}`,
      action: `${top.name} owns the conversation for queries where you should appear. Study their top-cited pages, then match their passage structure with your own original data and POV.`,
    };
  },

  // --- Visibility: per-LLM variance ---
  ({ report }) => {
    const scores = report.perLLM.map((l) => l.score);
    if (scores.length < 2) return null;
    const max = Math.max(...scores);
    const min = Math.min(...scores);
    if (max === 0) return null;
    if (max - min < 30) return null;
    const worst = report.perLLM.find((l) => l.score === min)!;
    return {
      id: "llm-variance",
      intent: "balance-llm-visibility",
      title: `Visibility is uneven across providers (${worst.provider} lags)`,
      severity: "P2",
      category: "visibility",
      evidence: `${worst.provider} scores ${worst.score}% vs max ${max}%`,
      action: `${worst.provider} underweights you relative to other AI engines. Each engine sources differently — investigate what sites ${worst.provider} cites for your category and secure placements there.`,
    };
  },

  // --- Content: sentiment skew ---
  ({ report }) => {
    const { positive, neutral, negative } = report.sentimentBreakdown;
    const total = positive + neutral + negative;
    if (total === 0) return null;
    if (negative / total < 0.3) return null;
    return {
      id: "sentiment-negative",
      intent: "improve-sentiment",
      title: "Address negative sentiment signals",
      severity: "P1",
      category: "content",
      evidence: `${negative} negative mentions out of ${total}`,
      action:
        "AI models surfaced negative framing when mentioning you. Audit recent review sites, forum threads, and news mentions; address complaints publicly and publish rebuttal / update posts on the specific issues.",
    };
  },

  // --- Content: no mentions in discovery category ---
  ({ report }) => {
    const discoveryQs = report.perQuestion.filter(
      (q) => q.category === "discovery",
    );
    if (discoveryQs.length === 0) return null;
    const anyMention = discoveryQs.some((q) =>
      q.results.some((r) => r.mentioned),
    );
    if (anyMention) return null;
    return {
      id: "discovery-invisible",
      intent: "own-discovery-queries",
      title: "Invisible on unbranded discovery queries",
      severity: "P0",
      category: "content",
      evidence: `0 mentions across ${discoveryQs.length} "best/top X" queries`,
      action:
        "Users searching for unbranded category terms never see you. Create pillar content for each top product category ('best X for Y' listicles, buying guides) with your own data and expert POV. This is where most new customers discover brands via AI.",
    };
  },
];

/**
 * Pick the adapter for a given platform. Falls back to `fallbackAdapter`
 * (which emits strategy-only remediations) when the platform is unsupported,
 * so reports never crash on a newly-added platform.
 */
function getAdapter(platform: Platform): PlatformAdapter {
  if (platform === "shopify") return shopifyAdapter;
  return fallbackAdapter;
}

/**
 * Attach a Remediation to a DiagnosticRec using the correct adapter.
 * If the adapter lacks a builder for this intent, fall back to the
 * fallbackAdapter's strategy-only version.
 */
function attachRemediation(
  diag: DiagnosticRec,
  ctx: AdapterContext,
  adapter: PlatformAdapter,
): Recommendation {
  const builder =
    adapter.build[diag.intent] || fallbackAdapter.build[diag.intent];
  if (!builder) {
    return {
      ...diag,
      remediation: {
        kind: "manual",
        effort: "M",
        impact: "medium",
        steps: [
          {
            kind: "content-edit",
            targetUrls: [],
            brief: diag.action,
          },
        ],
        verify: { method: "manual", signal: "Human review" },
      },
    };
  }
  return { ...diag, remediation: builder(ctx) };
}

export function runRecommendationRules(ctx: RuleContext): Recommendation[] {
  return runRuleEngine(ctx);
}

function runRuleEngine(ctx: RuleContext): Recommendation[] {
  if (!ctx.aeo) {
    // Can't build platform-specific remediations without an AEO profile.
    // Shouldn't normally happen — analyzer always supplies one.
    return [];
  }
  const adapter = getAdapter(ctx.aeo.platform);
  const adapterCtx: AdapterContext = {
    aeo: ctx.aeo,
    audit: ctx.audit,
    report: ctx.report,
  };

  const out: Recommendation[] = [];
  for (const rule of rules) {
    try {
      const diag = rule(ctx);
      if (diag) out.push(attachRemediation(diag, adapterCtx, adapter));
    } catch (err) {
      console.warn(`[recommendations] rule threw:`, err);
    }
  }
  // Sort by severity P0 > P1 > P2, then by category.
  const order: Record<RecommendationSeverity, number> = { P0: 0, P1: 1, P2: 2 };
  out.sort((a, b) => order[a.severity] - order[b.severity]);
  return out;
}

/**
 * Ask Claude to personalize each fired recommendation's `action` text using
 * the brand catalog. Claude is explicitly told it may NOT add, remove, or
 * reorder recommendations — only rewrite `action` strings.
 */
async function personalizeActions(
  recs: Recommendation[],
  report: Omit<GEOReport, "recommendations" | "technicalAudit">,
  aeo: AEOProfile | null,
): Promise<Recommendation[]> {
  if (recs.length === 0) return recs;
  if (!aeo) return recs;

  const catalogBlock = `
Brand: ${report.siteName} (${report.url})
Top product types: ${aeo.productTypes.slice(0, 8).join(", ") || "—"}
Top collections:   ${aeo.collections
    .slice(0, 8)
    .map((c) => c.name)
    .join(", ") || "—"}
Top products:      ${aeo.topProducts
    .slice(0, 5)
    .map((p) => p.name)
    .join(" | ") || "—"}
About excerpt:     ${(aeo.aboutContent || "").slice(0, 400) || "—"}
`;

  const payload = recs.map((r) => ({ id: r.id, action: r.action }));

  const response = await anthropic.messages.create({
    model: BEDROCK_MODELS.sonnet4,
    max_tokens: 2000,
    messages: [
      {
        role: "user",
        content: `You are personalizing GEO recommendations for a specific brand. Rewrite each \`action\` string to reference the brand's real catalog where it makes the advice concrete. Keep it 1–2 sentences. Do NOT change \`id\`, do NOT add new items, do NOT remove items, do NOT reorder.

${catalogBlock}

Current recommendations:
${JSON.stringify(payload, null, 2)}

Return ONLY a JSON array of { "id": string, "action": string }, same ids, same length, same order. No markdown fences.`,
      },
    ],
  });

  const text =
    response.content[0].type === "text" ? response.content[0].text : "[]";
  const rewritten = parseLLMJson<{ id: string; action: string }[]>(text, []);
  if (!Array.isArray(rewritten) || rewritten.length === 0) return recs;

  const byId = new Map(rewritten.map((r) => [r.id, r.action]));
  return recs.map((r) => {
    const rewrite = byId.get(r.id);
    if (typeof rewrite === "string" && rewrite.trim().length >= 20) {
      return { ...r, action: rewrite.trim() };
    }
    return r;
  });
}

/**
 * Content-strategy layer: always produces 4–6 brand-specific content /
 * growth suggestions regardless of audit state. These are creative ideas
 * (FAQ pages, comparison content, long-tail topics, original research)
 * grounded in the brand's actual catalog + competitor set.
 *
 * All produced recs are kind: "strategy-only" so the fix agent skips them.
 * They complement the deterministic technical rules — technical fires on
 * real problems; strategy always fires so humans always have growth ideas.
 */
async function generateContentStrategyRecs(
  report: Omit<GEOReport, "recommendations" | "technicalAudit">,
  aeo: AEOProfile | null,
): Promise<Recommendation[]> {
  if (!aeo) return [];

  const catalogBlock = `
Brand: ${report.siteName} (${report.url})
Top product types: ${aeo.productTypes.slice(0, 8).join(", ") || "—"}
Top collections:   ${aeo.collections.slice(0, 8).map((c) => c.name).join(", ") || "—"}
Top products:      ${aeo.topProducts.slice(0, 5).map((p) => p.name).join(" | ") || "—"}
About excerpt:     ${(aeo.aboutContent || "").slice(0, 400) || "—"}

Top competitors AI named: ${report.competitors.slice(0, 5).map((c) => c.name).join(", ") || "—"}

Worst-performing queries (0 mentions):
${report.perQuestion
  .filter((q) => q.results.every((r) => !r.mentioned))
  .slice(0, 5)
  .map((q) => `  - "${q.question}" (${q.category})`)
  .join("\n") || "  (none)"}
`;

  const response = await anthropic.messages.create({
    model: BEDROCK_MODELS.sonnet4,
    max_tokens: 2500,
    messages: [
      {
        role: "user",
        content: `You are a GEO (Generative Engine Optimization) strategist. Produce 4-6 specific, brand-tailored CONTENT strategy recommendations that would improve this brand's visibility in AI chatbot answers (ChatGPT / Perplexity / Gemini).

${catalogBlock}

Focus on CREATIVE CONTENT ideas — not technical SEO (schema, robots.txt, llms.txt are handled elsewhere). Good categories of suggestion:
- Structured FAQ pages that match common AI queries
- Direct comparison pages ("<brand> vs <competitor>") for named competitors above
- Long-tail topic pillars around the brand's actual product types
- Original research / data stories in the brand's category
- Customer testimonial / review blocks on product pages
- Buying-guide content for the worst-performing query categories

Every recommendation must:
1. Reference the brand's actual catalog or actual competitors (no generic advice)
2. Be 1-2 sentences, action-oriented
3. Be something a content team can execute this quarter

Return ONLY a JSON array:
[
  { "title": "short imperative title (5-8 words)", "action": "1-2 sentence recommendation", "category": "content" | "authority" | "visibility", "severity": "P1" | "P2", "evidence": "one line describing why this matters for this brand" },
  ...
]
No markdown fences. Exactly 4-6 items.`,
      },
    ],
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "[]";
  type RawStrategy = {
    title: string;
    action: string;
    category: string;
    severity: string;
    evidence: string;
  };
  const raw = parseLLMJson<RawStrategy[]>(text, []);
  if (!Array.isArray(raw) || raw.length === 0) return [];

  const allowedCategory = new Set(["content", "authority", "visibility"]);
  const allowedSeverity = new Set(["P1", "P2"]);

  return raw
    .filter(
      (r) =>
        r &&
        typeof r.title === "string" &&
        typeof r.action === "string" &&
        allowedCategory.has(r.category) &&
        allowedSeverity.has(r.severity),
    )
    .slice(0, 6)
    .map((r, i): Recommendation => ({
      id: `content-strategy-${i + 1}`,
      title: r.title.trim(),
      severity: r.severity as Recommendation["severity"],
      category: r.category as Recommendation["category"],
      evidence: (r.evidence || "").trim() || "Creative growth opportunity",
      action: r.action.trim(),
      intent: "improve-citation-content",
      remediation: {
        kind: "strategy-only",
        effort: "L",
        impact: r.severity === "P1" ? "high" : "medium",
        steps: [
          {
            kind: "content-edit",
            targetUrls: [],
            brief: r.action.trim(),
          },
        ],
        verify: { method: "manual", signal: "Human review + next report" },
      },
    }));
}

async function generateRecommendations(
  report: Omit<GEOReport, "recommendations" | "technicalAudit">,
  audit: TechnicalAudit | null,
  aeo: AEOProfile | null,
  ctx?: AnalyzeCtx,
): Promise<Recommendation[]> {
  // Run both layers in parallel — technical rules are cheap, content
  // strategy is one Claude call (~5-8s).
  const [deterministicRaw, contentStrategy] = await Promise.all([
    Promise.resolve(runRuleEngine({ report, audit, aeo })),
    generateContentStrategyRecs(report, aeo).catch(async (err) => {
      await logError({
        phase: "analysis",
        severity: "warn",
        err,
        provider: "claude",
        reportId: ctx?.reportId,
        brandId: ctx?.brandId,
        context: { layer: "content-strategy" },
      });
      return [] as Recommendation[];
    }),
  ]);

  // Personalize the deterministic recs' `action` copy using brand context.
  let deterministic = deterministicRaw;
  if (deterministic.length > 0) {
    try {
      deterministic = await personalizeActions(deterministic, report, aeo);
    } catch (err) {
      await logError({
        phase: "analysis",
        severity: "warn",
        err,
        provider: "claude",
        reportId: ctx?.reportId,
        brandId: ctx?.brandId,
        context: { layer: "narrative" },
      });
    }
  }

  // Merge: technical rules first (ordered by severity), then content strategy.
  // Rule-engine output is already P0>P1>P2 sorted.
  const order: Record<RecommendationSeverity, number> = { P0: 0, P1: 1, P2: 2 };
  const sortedStrategy = [...contentStrategy].sort(
    (a, b) => order[a.severity] - order[b.severity],
  );

  return [...deterministic, ...sortedStrategy];
}

// --- Main report builder ---

export async function analyzeReport(
  siteProfile: SiteProfile,
  questions: { question: string; category: string }[],
  allResponses: LLMResponse[][],
  extras: {
    audit?: TechnicalAudit | null;
    aeo?: AEOProfile | null;
    ctx?: AnalyzeCtx;
  } = {}
): Promise<GEOReport> {
  const ctx = extras.ctx;
  // Phase 1 — synchronous deterministic analysis per (question, provider).
  const directByQuestion = questions.map((_q, i) => {
    const responses = allResponses[i] || [];
    return responses.map((r) => ({
      provider: r.provider,
      answer: r.answer || "",
      mentionType: r.error
        ? ("none" as const)
        : detectDirectMention(
            r.answer,
            siteProfile.domain,
            siteProfile.siteName,
            siteProfile.brandAliases || [],
          ),
      keywords: r.error
        ? []
        : extractKeywords(r.answer, siteProfile.domain, siteProfile.siteName),
      citations: r.error
        ? []
        : extractCitations(r.answer, siteProfile.domain, r.sourceCitations),
      mentionPosition: r.error
        ? ("none" as const)
        : detectMentionPosition(
            r.answer,
            siteProfile.domain,
            siteProfile.siteName,
            siteProfile.brandAliases || [],
          ),
    }));
  });

  // Phase 2 — group questions with at least one non-empty answer into batches.
  const batches: BatchItem[][] = [];
  let currentBatch: BatchItem[] = [];
  for (let i = 0; i < questions.length; i++) {
    const answers = directByQuestion[i]
      .filter((r) => r.answer)
      .map((r) => ({ provider: r.provider, answer: r.answer }));
    if (answers.length === 0) continue;
    currentBatch.push({ questionIndex: i, answers });
    if (currentBatch.length >= ANALYSIS_BATCH_SIZE) {
      batches.push(currentBatch);
      currentBatch = [];
    }
  }
  if (currentBatch.length > 0) batches.push(currentBatch);

  // Phase 3 — dispatch batches in parallel (capped concurrency).
  console.log(
    `[analyzer] dispatching ${batches.length} batch(es) of up to ${ANALYSIS_BATCH_SIZE} questions, concurrency=${ANALYSIS_CONCURRENCY}`,
  );
  const t0 = Date.now();
  const batchResults = await pMap(batches, ANALYSIS_CONCURRENCY, (batch) =>
    analyzeBatch(batch, siteProfile, ctx),
  );
  console.log(`[analyzer] batched LLM analysis took ${Date.now() - t0}ms`);

  // Phase 4 — merge into per-question CS map.
  const csByQuestion = new Map<number, Map<string, AnalysisResult>>();
  for (const batchResult of batchResults) {
    for (const [qIdx, providerMap] of batchResult) {
      csByQuestion.set(qIdx, providerMap);
    }
  }

  // Phase 5 — assemble per-question results.
  const perQuestion: QuestionResult[] = [];
  const allBrandsFound: string[] = [];
  for (let i = 0; i < questions.length; i++) {
    const directs = directByQuestion[i];
    const csMap = csByQuestion.get(i) || new Map<string, AnalysisResult>();
    const results: ProviderResult[] = directs.map((r) => {
      const cs = csMap.get(r.provider);
      let mentionType: "direct" | "contextual" | "none" = r.mentionType;
      if (mentionType === "none" && cs?.contextual) {
        mentionType = "contextual";
      }
      const sentiment =
        mentionType !== "none"
          ? cs?.sentiment || "neutral"
          : ("none" as const);
      const score =
        mentionType === "direct"
          ? 1.0
          : mentionType === "contextual"
            ? 0.5
            : 0.0;
      return {
        provider: r.provider,
        mentioned: mentionType !== "none",
        mentionType,
        mentionPosition:
          mentionType === "direct"
            ? r.mentionPosition
            : mentionType === "contextual"
              ? "mid"
              : "none",
        sentiment,
        keywords: r.keywords,
        citations: r.citations,
        answer: r.answer,
        score,
      };
    });
    for (const [, cs] of csMap) {
      if (cs.brandsFound) allBrandsFound.push(...cs.brandsFound);
    }
    perQuestion.push({
      question: questions[i].question,
      category: questions[i].category,
      results,
    });
  }

  // Calculate per-LLM stats
  const providers = ["chatgpt", "gemini", "perplexity"];
  const perLLM = providers.map((provider) => {
    const providerResults = perQuestion.flatMap((q) =>
      q.results.filter((r) => r.provider === provider)
    );
    const totalScore = providerResults.reduce((sum, r) => sum + r.score, 0);
    const mentionCount = providerResults.filter((r) => r.mentioned).length;
    const citationCount = providerResults.reduce(
      (sum, r) => sum + r.citations.filter((c) => c.isTarget).length,
      0
    );

    // Average position
    const positions = providerResults
      .filter((r) => r.mentionPosition !== "none")
      .map((r) => r.mentionPosition);
    const avgPosition = positions.length > 0
      ? getMostCommonPosition(positions as ("early" | "mid" | "late")[])
      : "none" as const;

    const score = providerResults.length > 0
      ? Math.round((totalScore / providerResults.length) * 100)
      : 0;
    return { provider, score, mentionCount, citationCount, avgPosition };
  });

  // Overall metrics
  const allResults = perQuestion.flatMap((q) => q.results);
  const allScores = allResults.map((r) => r.score);
  const overallScore =
    allScores.length > 0
      ? Math.round(
          (allScores.reduce((sum, s) => sum + s, 0) / allScores.length) * 100
        )
      : 0;

  // Mention rate: % of questions where at least one provider mentioned the site
  const questionsWithMention = perQuestion.filter((q) =>
    q.results.some((r) => r.mentioned)
  ).length;
  const mentionRate =
    perQuestion.length > 0
      ? Math.round((questionsWithMention / perQuestion.length) * 100)
      : 0;

  // Citation rate: % of mentions that have a target citation
  const totalMentions = allResults.filter((r) => r.mentioned).length;
  const mentionsWithCitation = allResults.filter(
    (r) => r.mentioned && r.citations.some((c) => c.isTarget)
  ).length;
  const citationRate =
    totalMentions > 0
      ? Math.round((mentionsWithCitation / totalMentions) * 100)
      : 0;

  // Average mention position
  const allPositions = allResults
    .filter((r) => r.mentionPosition !== "none")
    .map((r) => r.mentionPosition) as ("early" | "mid" | "late")[];
  const avgMentionPosition =
    allPositions.length > 0 ? getMostCommonPosition(allPositions) : "none" as const;

  // Sentiment breakdown
  const sentimentBreakdown = {
    positive: allResults.filter((r) => r.sentiment === "positive").length,
    neutral: allResults.filter((r) => r.sentiment === "neutral").length,
    negative: allResults.filter((r) => r.sentiment === "negative").length,
  };

  // Competitors — aggregated from brands found in each question's analysis
  const brandCounts = new Map<string, number>();

  // Build exclusion set: brand name + aliases + domain variations
  const ownBrandTerms = new Set<string>();
  ownBrandTerms.add(siteProfile.siteName.toLowerCase());
  ownBrandTerms.add(siteProfile.domain.toLowerCase());
  const domainBase = extractDomainBase(siteProfile.domain).replace(/^(www|the)/, "").toLowerCase();
  if (domainBase.length > 2) ownBrandTerms.add(domainBase);
  for (const alias of (siteProfile.brandAliases || [])) {
    ownBrandTerms.add(alias.toLowerCase());
  }

  function isOwnBrand(name: string): boolean {
    const lower = name.toLowerCase().trim();
    for (const term of ownBrandTerms) {
      if (lower === term) return true;
      if (term.length > 3 && (lower.includes(term) || term.includes(lower.replace(/\s+/g, "")))) return true;
    }
    return false;
  }

  console.log(`[competitors] Own brand terms to exclude:`, Array.from(ownBrandTerms));

  for (const brand of allBrandsFound) {
    const normalized = brand.trim();
    if (normalized.length < 2) continue;
    if (isOwnBrand(normalized)) continue;
    brandCounts.set(normalized, (brandCounts.get(normalized) || 0) + 1);
  }

  // Also count citation domains as competitors
  const flatResponses = allResponses.flat();
  const citationDomains = new Map<string, number>();
  for (const r of flatResponses) {
    if (r.error || !r.answer) continue;
    const citations = extractCitations(r.answer, siteProfile.domain, r.sourceCitations);
    for (const c of citations) {
      if (!c.isTarget) {
        citationDomains.set(c.domain, (citationDomains.get(c.domain) || 0) + 1);
      }
    }
  }

  const competitors = Array.from(brandCounts.entries())
    .map(([name, mentionCount]) => {
      const domainGuess = name.toLowerCase().replace(/\s+/g, "");
      let citationCount = 0;
      for (const [domain, count] of citationDomains) {
        if (domain.includes(domainGuess) || domainGuess.includes(domain.replace(/\..+$/, ""))) {
          citationCount += count;
        }
      }
      return { name, mentionCount, citationCount };
    })
    .sort((a, b) => b.mentionCount - a.mentionCount)
    .slice(0, 15);

  console.log(`[competitors] Found ${competitors.length} from ${allBrandsFound.length} total brand mentions:`, competitors.map(c => `${c.name}(${c.mentionCount})`));

  const partialReport: Omit<GEOReport, "recommendations" | "technicalAudit"> = {
    url: siteProfile.url,
    siteName: siteProfile.siteName,
    overallScore,
    mentionRate,
    citationRate,
    avgMentionPosition,
    sentimentBreakdown,
    perLLM,
    perQuestion,
    competitors,
  };

  const recommendations = await generateRecommendations(
    partialReport,
    extras.audit ?? null,
    extras.aeo ?? null,
    ctx,
  );

  return {
    ...partialReport,
    recommendations,
    technicalAudit: extras.audit ?? undefined,
  };
}

function getMostCommonPosition(positions: ("early" | "mid" | "late")[]): "early" | "mid" | "late" {
  const counts = { early: 0, mid: 0, late: 0 };
  for (const p of positions) counts[p]++;
  if (counts.early >= counts.mid && counts.early >= counts.late) return "early";
  if (counts.mid >= counts.late) return "mid";
  return "late";
}
