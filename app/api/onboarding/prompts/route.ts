import { auth } from "@clerk/nextjs/server";
import { AzureOpenAI } from "openai";
import { parseLLMJson } from "@/lib/parse-llm-json";
import { createBedrockClient, BEDROCK_MODELS } from "@/lib/ai-clients/bedrock";
import {
  createAzureOpenAIClient,
  AZURE_DEPLOYMENTS,
} from "@/lib/ai-clients/azure-openai";
import {
  CATEGORIES_COUNT,
  PROMPTS_PER_CATEGORY,
} from "@/lib/generation-constants";

export const maxDuration = 60;

interface ResponsesCreateParams {
  model: string;
  input: string;
  instructions?: string;
  tools?: { type: string; search_context_size?: string }[];
}

interface ResponsesCreateResult {
  output?: {
    type: string;
    content?: {
      type: string;
      text?: string;
    }[];
  }[];
}

type OpenAIWithResponses = Omit<AzureOpenAI, "responses"> & {
  responses: {
    create(params: ResponsesCreateParams): Promise<ResponsesCreateResult>;
  };
};

async function discoverCompetitors(input: {
  name: string;
  domain: string;
  industry: string;
  products: string;
  country: string;
}): Promise<string[]> {
  const { name, domain, industry, products, country } = input;
  try {
    const openai = createAzureOpenAIClient() as unknown as OpenAIWithResponses;
    const response = await openai.responses.create({
      model: AZURE_DEPLOYMENTS.gpt4o,
      instructions:
        "You are a market research assistant. Use web search to identify real, currently-operating competitor brands. Return ONLY valid JSON in the exact shape requested. Never invent brand names. If you cannot verify a competitor exists via web search, omit it.",
      input: `Find the top 5 to 8 real, currently-operating competitor brands of the company below. Use web search to verify each one actually exists and competes in the same space.

BRAND: ${name}
DOMAIN: ${domain || "unknown"}
INDUSTRY: ${industry || "unknown"}
PRODUCTS / SERVICES: ${products || "unknown"}
COUNTRY: ${country}

Selection rules:
- Must be a real brand findable on the web today (verify with web search).
- Must operate in the same product/service category as the brand above.
- Prefer competitors with meaningful presence in ${country}, but global competitors are acceptable if they sell into ${country}.
- Do NOT include the brand itself or any of its parent/subsidiary entities.
- If you cannot find at least 3 verified competitors, return fewer rather than padding with guesses.

Return ONLY this JSON shape, no markdown fences, no commentary:
{ "competitors": ["Brand A", "Brand B", "Brand C"] }`,
      tools: [{ type: "web_search", search_context_size: "medium" }],
    });

    let raw = "";
    for (const item of response.output || []) {
      if (item.type === "message") {
        for (const content of item.content || []) {
          if (content.type === "output_text" && content.text) {
            raw += content.text;
          }
        }
      }
    }

    const parsed = parseLLMJson<{ competitors?: string[] }>(raw, {});
    const competitors = Array.isArray(parsed.competitors)
      ? parsed.competitors
          .map((c) => (typeof c === "string" ? c.trim() : ""))
          .filter((c) => c.length > 0 && c.toLowerCase() !== name.toLowerCase())
          .slice(0, 8)
      : [];

    console.log(
      `[onboarding/prompts] competitors discovered for "${name}":`,
      competitors,
    );
    return competitors;
  } catch (err) {
    console.error("[onboarding/prompts] competitor discovery failed:", err);
    return [];
  }
}

export async function POST(request: Request) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const promptsPerCategory = PROMPTS_PER_CATEGORY;

  let name: string,
    description: string,
    industry: string,
    products: string,
    country: string,
    domain: string,
    categories: { name: string; description: string }[];
  try {
    const body = await request.json();
    name = body.name;
    description = body.description || "";
    industry = body.industry || "";
    products = body.products || "";
    country = body.country || "United States";
    domain = body.domain || "";
    categories = body.categories;
    if (!name || !Array.isArray(categories) || categories.length === 0) {
      throw new Error("Missing required fields");
    }
    if (categories.length > CATEGORIES_COUNT) {
      return Response.json(
        { error: `Maximum ${CATEGORIES_COUNT} categories supported.` },
        { status: 400 },
      );
    }
  } catch {
    return Response.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }

  try {
    const competitors = await discoverCompetitors({
      name,
      domain,
      industry,
      products,
      country,
    });

    const competitorBlock =
      competitors.length > 0
        ? `REAL COMPETITORS (verified via web search — use these names EXACTLY when a query needs a competitor; do NOT invent or substitute other names):
${competitors.map((c) => `- ${c}`).join("\n")}`
        : `REAL COMPETITORS: (none verified — see Rule 3)`;

    const competitorRule =
      competitors.length > 0
        ? `3. Mix queries WITH brand name and WITHOUT:
   - Without: "best premium shirts for men" (discovery)
   - With: "${name} reviews" or "${name} vs <one of REAL COMPETITORS>" (comparison)
   - When a query needs a competitor name, use ONLY a name from REAL COMPETITORS above. NEVER invent competitor names.`
        : `3. Mix queries WITH brand name and WITHOUT:
   - Without: "best premium shirts for men" (discovery)
   - With: "${name} reviews", "is ${name} worth it" (branded reputation only)
   - REAL COMPETITORS is empty: do NOT generate any query of the form "${name} vs [competitor]" or "alternatives to [competitor]". Use unbranded phrasing for comparison/alternatives categories instead (e.g. "best [product type] brands ${country}", "top alternatives to [generic category]").`;

    const anthropic = createBedrockClient();

    const categoryList = categories
      .map((c, i) => `${i + 1}. ${c.name}: ${c.description}`)
      .join("\n");

    const currentYear = new Date().getFullYear();

    const response = await anthropic.messages.create({
      model: BEDROCK_MODELS.sonnet4,
      max_tokens: 4000,
      messages: [
        {
          role: "user",
          content: `Generate ${categories.length * promptsPerCategory} short search queries that real people type into ChatGPT, Perplexity, or Google AI.

CURRENT YEAR: ${currentYear} (use this year in any queries that reference a year — e.g. "best X brands ${currentYear}")
BRAND: ${name}
INDUSTRY: ${industry || "business"}
PRODUCTS: ${products || "various products/services"}
COUNTRY: ${country}
ABOUT: ${description}

${competitorBlock}

CATEGORIES (generate exactly ${promptsPerCategory} queries per category):
${categoryList}

RULES — THIS IS CRITICAL:
1. Keep queries SHORT — 3 to 10 words max. Real users type quick searches, not paragraphs.
2. Use natural language — how a friend would ask, not formal writing.
${competitorRule}
4. Include ${country}-specific terms only when natural (don't force city names).
5. NO long descriptions, NO essay-style questions, NO specific scenarios.

GOOD EXAMPLES (these are the QUERY SHAPES we want):
- "best premium menswear brands India"          ← discovery
- "${name} vs ${competitors[0] ?? "[competitor]"} which is better"           ← comparison
- "alternatives to ${competitors[0] ?? "[competitor]"}"        ← alternatives
- "is ${name} worth the price"                  ← branded reputation
- "what to wear to a sangeet men India"         ← use-case
- "${name} shirt quality reviews"               ← branded reputation

BAD EXAMPLES (DO NOT generate queries like these):
- "What are the best designer blazer styles for professional women attending corporate meetings in Delhi's formal work environment?" ← TOO LONG
- "I need luxury casual outfits for weekend brunches in Bangalore" ← TOO SPECIFIC

ABSOLUTE BANS — never generate queries about:
- Shipping / delivery / delivery time / COD
- Payment methods / cash on delivery
- Return policy / refunds / exchanges
- Size charts / sizing / fit guide
- Customer service / store hours / contact / account
- Discount codes / promo / coupons / sale dates
These are operational queries. LLMs cannot answer them and they don't measure visibility. If a category looks operational, replace its queries with discovery / comparison / alternatives / branded-reputation / use-case queries instead.

Return a JSON array: [{ "categoryName": "string", "text": "string" }]
${categories.length * promptsPerCategory} entries total. Only JSON, no markdown fences.`,
        },
      ],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "[]";
    const prompts = parseLLMJson<{ categoryName: string; text: string }[]>(
      text,
      []
    );

    return Response.json({ prompts, competitors });
  } catch (err) {
    console.error("[onboarding/prompts] Claude call failed:", err);
    return Response.json(
      { error: "Failed to generate prompts" },
      { status: 500 }
    );
  }
}
