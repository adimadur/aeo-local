import {
  GeneratedQuestion,
  QuestionCategory,
  QUESTION_CATEGORIES,
  PERSONAS,
  JOURNEY_STAGES,
  SiteProfile,
} from "./types";
import type { AEOProfile } from "./crawler";
import { parseLLMJson } from "./parse-llm-json";
import { PROMPTS_PER_CATEGORY, TOTAL_PROMPTS } from "./generation-constants";
import { logError } from "./error-log";
import { createBedrockClient, BEDROCK_MODELS } from "./ai-clients/bedrock";

const anthropic = createBedrockClient();

export interface GenerationContext {
  /** Free-text industry label extracted at onboarding (e.g. "premium denim"). */
  industry?: string;
  /** Comma-separated product/service summary from onboarding. */
  products?: string;
  /** Target country for locale-aware seeding. */
  country?: string;
  /** Full AEO profile from the crawler, when available. */
  aeo?: AEOProfile | null;
  /** Pipeline IDs for ErrorLog correlation. */
  reportId?: string | null;
  brandId?: string | null;
}

/**
 * Build a typed catalog summary consumed by the prompt. Keeps the Claude
 * input tight and deterministic — we only pass high-signal fields.
 */
function summarizeCatalog(aeo: AEOProfile | null | undefined) {
  if (!aeo) return null;
  const productTypes = aeo.productTypes.slice(0, 10);
  const collections = aeo.collections
    .map((c) => c.name)
    .filter((n) => n && n.length < 60)
    .slice(0, 10);
  const topProducts = aeo.topProducts
    .map((p) => p.name)
    .filter((n) => !!n)
    .slice(0, 5);
  const priceTier = (() => {
    const pr = aeo.priceRange;
    if (!pr) return null;
    const mid = (pr.min + pr.max) / 2;
    const ccy = pr.currency || "USD";
    if (ccy === "USD" || ccy === "EUR" || ccy === "GBP") {
      if (mid < 30) return "budget";
      if (mid < 100) return "mid-range";
      if (mid < 300) return "premium";
      return "luxury";
    }
    return null;
  })();
  return {
    productTypes,
    collections,
    topProducts,
    priceRange: aeo.priceRange,
    priceTier,
    about: (aeo.aboutContent || "").slice(0, 600),
  };
}

function buildPrompt(
  profile: SiteProfile,
  ctx: GenerationContext,
  currentYear: number,
  catalog: ReturnType<typeof summarizeCatalog>,
) {
  const catalogBlock = catalog
    ? `
Product types: ${catalog.productTypes.join(", ") || "(none extracted)"}
Collections:   ${catalog.collections.join(", ") || "(none extracted)"}
Top products:  ${catalog.topProducts.join(" | ") || "(none extracted)"}
Price range:   ${
        catalog.priceRange
          ? `${catalog.priceRange.min}-${catalog.priceRange.max} ${catalog.priceRange.currency} (tier: ${catalog.priceTier ?? "unknown"})`
          : "(unknown)"
      }
Brand story excerpt: ${catalog.about || "(none)"}`
    : "(No structured catalog available — work only from description + content.)";

  const industryLine = ctx.industry ? `Industry: ${ctx.industry}` : "";
  const productsLine = ctx.products ? `Products/services: ${ctx.products}` : "";
  const countryLine = ctx.country ? `Target country: ${ctx.country}` : "";

  const categories: QuestionCategory[] = [...QUESTION_CATEGORIES];

  return `You are an expert at Generative Engine Optimization (GEO). Generate ${TOTAL_PROMPTS} natural-language questions real users ask AI chatbots (ChatGPT / Perplexity / Gemini) where this brand COULD surface as a recommendation.

Current year: ${currentYear} (use this year if a query references a year)
Website: ${profile.url}
Name: ${profile.siteName}
Description: ${profile.description}
${industryLine}
${productsLine}
${countryLine}

Structured catalog (use this heavily — prefer real product types / collection names over generic phrasing):${catalogBlock}

Generate exactly ${PROMPTS_PER_CATEGORY} questions per category, ${TOTAL_PROMPTS} total, across these ${categories.length} categories:
- discovery      (${PROMPTS_PER_CATEGORY}): unbranded "best/top X" queries. MUST seed at least 3 from real product types or collections above (e.g. "best selvedge denim jeans", "best gripper socks for running").
- branded        (${PROMPTS_PER_CATEGORY}): "${profile.siteName} reviews / worth it / quality" — MUST include the site name.
- comparison     (${PROMPTS_PER_CATEGORY}): "${profile.siteName} vs {real competitor}" — MUST include the site name AND a plausible real competitor in the same category + country.
- alternatives   (${PROMPTS_PER_CATEGORY}): "alternatives to {real competitor}", "brands like {competitor}" — unbranded.
- use-case       (${PROMPTS_PER_CATEGORY}): occasion/problem-driven unbranded queries. MUST seed at least 3 from real collection or product names (e.g. "what to wear for a hike in cold weather", "best socks for marathon training").

COVERAGE RULES:
- Across all ${TOTAL_PROMPTS} questions, at least 3 distinct personas from: ${PERSONAS.join(", ")} must be represented via the "persona" field.
- At least 3 distinct journey stages from: ${JOURNEY_STAGES.join(", ")} must be represented via the "stage" field.
- Each question must be 3–10 words, natural phrasing, no marketing fluff.

ABSOLUTE BANS — never generate queries about shipping, delivery, returns, refunds, exchanges, sizing/fit, customer service, store hours, account, contact, discount codes, promos, sale dates. These are operational and don't measure AI visibility.

OUTPUT FORMAT: Respond with a JSON array only, no prose, no fences. Each item:
{
  "question": "string (3-10 words)",
  "category": "discovery" | "branded" | "comparison" | "alternatives" | "use-case",
  "persona": "${PERSONAS.join('" | "')}",
  "stage": "${JOURNEY_STAGES.join('" | "')}"
}

Exactly ${TOTAL_PROMPTS} items. Categories MUST match the enum exactly (lowercase, no prefix).`;
}

/**
 * Jaccard-style token overlap for dedupe. Returns 0..1.
 */
function tokenOverlap(a: string, b: string): number {
  const tok = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 3),
    );
  const ta = tok(a);
  const tb = tok(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersect = 0;
  for (const t of ta) if (tb.has(t)) intersect++;
  const union = ta.size + tb.size - intersect;
  return intersect / union;
}

/**
 * Dedupe within each category — drop any question whose token overlap with
 * an already-kept question in the same category exceeds threshold.
 */
function dedupeByCategory(
  questions: GeneratedQuestion[],
  threshold = 0.7,
): GeneratedQuestion[] {
  const byCategory = new Map<string, GeneratedQuestion[]>();
  const kept: GeneratedQuestion[] = [];
  for (const q of questions) {
    const list = byCategory.get(q.category) || [];
    const isDuplicate = list.some(
      (existing) => tokenOverlap(existing.question, q.question) >= threshold,
    );
    if (isDuplicate) continue;
    list.push(q);
    byCategory.set(q.category, list);
    kept.push(q);
  }
  return kept;
}

function validateQuestions(raw: unknown[]): GeneratedQuestion[] {
  const categorySet = new Set<string>(QUESTION_CATEGORIES);
  const personaSet = new Set<string>(PERSONAS);
  const stageSet = new Set<string>(JOURNEY_STAGES);
  const out: GeneratedQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const question = typeof row.question === "string" ? row.question.trim() : "";
    const category = typeof row.category === "string" ? row.category.trim() : "";
    if (!question || question.length < 3) continue;
    if (!categorySet.has(category)) continue;
    const q: GeneratedQuestion = {
      question,
      category: category as QuestionCategory,
    };
    if (typeof row.persona === "string" && personaSet.has(row.persona)) {
      q.persona = row.persona as GeneratedQuestion["persona"];
    }
    if (typeof row.stage === "string" && stageSet.has(row.stage)) {
      q.stage = row.stage as GeneratedQuestion["stage"];
    }
    out.push(q);
  }
  return out;
}

class GenerationError extends Error {
  cause?: unknown;
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "GenerationError";
    this.cause = cause;
  }
}

async function callClaude(content: string): Promise<unknown[]> {
  const response = await anthropic.messages.create({
    model: BEDROCK_MODELS.sonnet4,
    max_tokens: 5000,
    messages: [{ role: "user", content }],
  });
  const text =
    response.content[0].type === "text" ? response.content[0].text : "";
  const parsed = parseLLMJson<unknown>(text, null);
  if (!Array.isArray(parsed)) {
    throw new GenerationError(
      `Generator did not return a JSON array (got ${typeof parsed}).`,
      { snippet: text.slice(0, 200) },
    );
  }
  return parsed;
}

export async function generateQuestions(
  profile: SiteProfile,
  ctx: GenerationContext = {},
): Promise<GeneratedQuestion[]> {
  const currentYear = new Date().getFullYear();
  const catalog = summarizeCatalog(ctx.aeo);
  const prompt = buildPrompt(profile, ctx, currentYear, catalog);

  let raw: unknown[];
  try {
    raw = await callClaude(prompt);
  } catch (err) {
    // One retry with a stricter instruction — usually fixes truncation or
    // non-JSON prose.
    await logError({
      phase: "questions",
      severity: "warn",
      err,
      provider: "claude",
      reportId: ctx.reportId,
      brandId: ctx.brandId,
      context: { attempt: 1 },
    });
    const stricter =
      prompt +
      "\n\nIMPORTANT: Return ONLY a valid JSON array of exactly " +
      TOTAL_PROMPTS +
      " items. No markdown fences, no explanation.";
    try {
      raw = await callClaude(stricter);
    } catch (retryErr) {
      await logError({
        phase: "questions",
        severity: "fatal",
        err: retryErr,
        provider: "claude",
        reportId: ctx.reportId,
        brandId: ctx.brandId,
        context: { attempt: 2, profileSiteName: profile.siteName },
      });
      throw retryErr;
    }
  }

  let questions = validateQuestions(raw);
  questions = dedupeByCategory(questions, 0.7);

  if (questions.length === 0) {
    throw new GenerationError(
      "Question generator returned no valid questions after validation.",
    );
  }

  const catalogCount = catalog?.productTypes.length || 0;
  const collCount = catalog?.collections.length || 0;
  if (catalogCount === 0 && collCount === 0) {
    console.warn(
      "[question-generator] no structured catalog available — prompts will be generic",
    );
  }

  return questions;
}

export { GenerationError };
