import { auth } from "@clerk/nextjs/server";
import { createBedrockClient, BEDROCK_MODELS } from "@/lib/ai-clients/bedrock";
import { parseLLMJson } from "@/lib/parse-llm-json";
import { CATEGORIES_COUNT, isIndustry } from "@/lib/generation-constants";

export const maxDuration = 60;

export async function POST(request: Request) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let name: string, description: string, industry: string, products: string, country: string;
  try {
    const body = await request.json();
    name = body.name;
    description = body.description || "";
    industry = body.industry || "";
    products = body.products || "";
    country = body.country || "United States";
    if (!name) throw new Error("Missing name");
  } catch {
    return Response.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }

  if (industry && !isIndustry(industry)) {
    return Response.json(
      { error: "Invalid industry. Pick one from the supported list." },
      { status: 400 }
    );
  }

  try {
    const anthropic = createBedrockClient();
    const response = await anthropic.messages.create({
      model: BEDROCK_MODELS.sonnet4,
      max_tokens: 1000,
      messages: [
        {
          role: "user",
          content: `For a ${industry || "business"} company called "${name}" that offers ${products || "various products/services"}, targeting customers in ${country}, suggest exactly ${CATEGORIES_COUNT} categories of questions that real users ask AI chatbots like ChatGPT, Claude, or Perplexity when they are RESEARCHING WHAT TO BUY.

Company description: ${description}

EVERY category MUST fit one of these GEO-relevant intents:
1. Category discovery — unbranded "best/top X" queries
2. Brand reputation — "is X worth it / is X good / X reviews"
3. Comparison — "X vs Y / X or Y"
4. Alternatives — "alternatives to / similar to"
5. Use-case / occasion — "what to wear/buy for X"

DO NOT suggest categories about:
- Shipping, delivery, COD, payment methods
- Returns, refunds, exchanges
- Sizing, fit, size charts
- Customer service, store hours, contact, account
- Discounts, coupons, promo codes
These are post-purchase concerns — LLMs cannot answer them and they do not measure brand visibility.

Return a JSON array of exactly ${CATEGORIES_COUNT} items: [{ "name": "string", "description": "string" }]
Only JSON, no markdown fences, no other text.`,
        },
      ],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "[]";
    const categories = parseLLMJson<{ name: string; description: string }[]>(
      text,
      []
    );

    return Response.json({ categories });
  } catch (err) {
    console.error("[onboarding/categories] Claude call failed:", err);
    return Response.json(
      { error: "Failed to generate categories" },
      { status: 500 }
    );
  }
}
