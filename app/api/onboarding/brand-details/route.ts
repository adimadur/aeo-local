import { auth } from "@clerk/nextjs/server";
import { createBedrockClient, BEDROCK_MODELS } from "@/lib/ai-clients/bedrock";
import { crawlSiteV2, aeoToSiteProfile, detectBrandAliases } from "@/lib/crawler";
import { parseLLMJson } from "@/lib/parse-llm-json";
import { prisma } from "@/lib/db";
import { CRAWL_PAGES, INDUSTRIES, isIndustry } from "@/lib/generation-constants";
import { logError } from "@/lib/error-log";

// Crawler + 2 Claude calls — needs more than the 10s default on Vercel Hobby.
export const maxDuration = 60;

export async function POST(request: Request) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let url: string;
  try {
    const body = await request.json();
    url = body.url;
    if (!url) throw new Error("Missing url");
    new URL(url);
  } catch {
    return Response.json({ error: "Invalid or missing URL" }, { status: 400 });
  }

  const domain = new URL(url).hostname.replace(/^www\./, "");

  const user = await prisma.user.findUnique({
    where: { clerkId },
    select: { id: true },
  });

  // Fixed crawl size for everyone — generation is no longer plan-gated.
  const crawl = await crawlSiteV2(url, CRAWL_PAGES);
  if (!crawl.ok) {
    await logError({
      phase: "crawl",
      err: `onboarding crawl failed: ${crawl.reason}`,
      userId: user?.id,
      context: { url, reason: crawl.reason, domain },
    });
    const errorByReason: Record<string, string> = {
      not_shopify:
        "We couldn't recognise the platform on this site. Try a different URL.",
      sitemap_empty:
        "We reached the site but found no products or categories. The sitemap looks empty — try a more specific storefront URL.",
      api_blocked_and_no_sitemap:
        "This website blocked our crawler and has no public sitemap. Try a different URL or contact support.",
      fetch_failed:
        "We couldn’t analyze this website because it blocks automated access (robots/sitemap restrictions). Please try another website URL.",
      bot_blocked:
        "This website is protected by a bot-detection service (Cloudflare, Akamai, or similar) that blocks automated crawlers. We can't audit it — try a different URL.",
    };
    return Response.json(
      {
        error: errorByReason[crawl.reason] || "Could not crawl this URL.",
        reason: crawl.reason,
      },
      { status: 422 },
    );
  }

  const profile = aeoToSiteProfile(crawl.profile);
  const { aliases: brandAliases, brandName } = await detectBrandAliases(profile);
  const name = brandName || profile.siteName;
  const description = profile.description;

  // Use Claude to extract industry, products, and target country
  let industry = "";
  let products = "";
  // Default country from TLD
  const tld = domain.split(".").pop()?.toLowerCase() || "";
  const TLD_COUNTRIES: Record<string, string> = {
    in: "India", uk: "United Kingdom", au: "Australia", ca: "Canada",
    de: "Germany", fr: "France", jp: "Japan", br: "Brazil",
    mx: "Mexico", it: "Italy", es: "Spain", nl: "Netherlands",
  };
  let country = TLD_COUNTRIES[tld] || "United States";
  try {
    const anthropic = createBedrockClient();
    const response = await anthropic.messages.create({
      model: BEDROCK_MODELS.sonnet4,
      max_tokens: 500,
      messages: [
        {
          role: "user",
          content: `Given this website content, classify the brand's industry and extract its main products/services.

Website: ${url}
Name: ${name}
Description: ${description}

Content (first 4000 chars):
${profile.content.slice(0, 4000)}

The industry MUST be exactly one of these labels (copy the string verbatim, do not invent new ones):
${INDUSTRIES.map((i) => `- ${i}`).join("\n")}

If none fit perfectly, choose the closest match. Do not return an empty string.

Return JSON: { "industry": "string", "products": ["product1", "product2", ...], "country": "string" }
The country should be the primary market this brand targets (based on currency, shipping info, language, TLD).
Only JSON, no markdown fences, no other text.`,
        },
      ],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "{}";
    const parsed = parseLLMJson<{ industry?: string; products?: string[]; country?: string }>(
      text,
      {}
    );
    industry = isIndustry(parsed.industry) ? parsed.industry : "";
    products = Array.isArray(parsed.products)
      ? parsed.products.join(", ")
      : "";
    country = parsed.country || country;
  } catch (err) {
    await logError({
      phase: "onboarding",
      severity: "warn",
      err,
      provider: "claude",
      userId: user?.id,
      context: { url, domain, hint: "industry/products/country extraction" },
    });
  }

  // Return all data including crawled content for saving later
  return Response.json({
    name,
    description,
    industry,
    products,
    country,
    domain,
    url,
    crawledContent: profile.content,
    brandAliases: brandAliases || [],
  });
}
