import { auth, currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import {
  CATEGORIES_COUNT,
  PROMPTS_PER_CATEGORY,
  FREE_BRAND_LIMIT,
  isIndustry,
} from "@/lib/generation-constants";

export const maxDuration = 60;

async function getOrCreateUser(clerkId: string) {
  let user = await prisma.user.findUnique({ where: { clerkId } });
  if (!user) {
    const clerkUser = await currentUser();
    user = await prisma.user.create({
      data: {
        clerkId,
        email: clerkUser?.emailAddresses[0]?.emailAddress ?? "",
        name:
          [clerkUser?.firstName, clerkUser?.lastName]
            .filter(Boolean)
            .join(" ") || null,
      },
    });
  }
  return user;
}

interface CategoryInput {
  name: string;
  prompts: { text: string; enabled: boolean }[];
}

export async function POST(request: Request) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let data: {
    url: string;
    name: string;
    description: string;
    industry: string;
    products: string;
    country?: string;
    crawledContent?: string;
    brandAliases?: string[];
    regenerate?: boolean;
    categories: CategoryInput[];
  };
  const user = await getOrCreateUser(clerkId);

  try {
    data = await request.json();
    if (!data.url || !data.name || !Array.isArray(data.categories)) {
      throw new Error("Missing required fields");
    }
    new URL(data.url);

    // Generation is no longer plan-gated. Hard cap at the fixed 5×5 size to
    // keep the UI/data model predictable and Stripe billing logic simple.
    if (data.categories.length > CATEGORIES_COUNT) {
      return Response.json(
        { error: `Maximum ${CATEGORIES_COUNT} categories supported.` },
        { status: 400 }
      );
    }
    if (data.categories.length < 1) {
      return Response.json(
        { error: "At least 1 category is required" },
        { status: 400 }
      );
    }
    if (data.industry && !isIndustry(data.industry)) {
      return Response.json(
        { error: "Invalid industry. Pick one from the supported list." },
        { status: 400 }
      );
    }
    for (const cat of data.categories) {
      if (!cat.name || typeof cat.name !== "string") {
        return Response.json(
          { error: "Each category must have a name" },
          { status: 400 }
        );
      }
      if (!Array.isArray(cat.prompts) || cat.prompts.length === 0) {
        return Response.json(
          { error: `Category "${cat.name}" must have at least 1 prompt` },
          { status: 400 }
        );
      }
      if (cat.prompts.length > PROMPTS_PER_CATEGORY) {
        return Response.json(
          { error: `Category "${cat.name}" exceeds maximum of ${PROMPTS_PER_CATEGORY} prompts.` },
          { status: 400 }
        );
      }
      for (const p of cat.prompts) {
        if (!p.text || typeof p.text !== "string" || p.text.trim().length === 0) {
          return Response.json(
            { error: "Each prompt must have non-empty text" },
            { status: 400 }
          );
        }
      }
    }
  } catch {
    return Response.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }

  try {
    const domain = new URL(data.url).hostname.replace(/^www\./, "");

    // Check if brand already exists with prompts
    const existingBrand = await prisma.brand.findFirst({
      where: { userId: user.id, domain, isVisible: true },
      orderBy: { createdAt: "desc" },
      include: { categories: { include: { prompts: { take: 1 } } } },
    });

    if (data.regenerate && existingBrand && !existingBrand.isUnlocked) {
      return Response.json(
        { error: "Regenerating prompts requires unlocking this brand ($29 one-time)." },
        { status: 402 }
      );
    }

    // ── Brand-creation gate: free user gets FREE_BRAND_LIMIT brands; subsequent need credit ──
    let creditToConsume: { id: string; stripePaymentIntentId: string } | null = null;
    const willUpdateExisting = Boolean(data.regenerate && existingBrand);

    if (!willUpdateExisting) {
      const ownedCount = await prisma.brand.count({
        where: { userId: user.id },
      });
      if (ownedCount >= FREE_BRAND_LIMIT) {
        const credit = await prisma.brandUnlockCredit.findFirst({
          where: { userId: user.id, consumedAt: null },
          orderBy: { createdAt: "asc" },
          select: { id: true, stripePaymentIntentId: true },
        });
        if (!credit) {
          return Response.json(
            {
              error: "payment_required",
              message:
                "Adding another brand requires a one-time $29 payment.",
            },
            { status: 402 }
          );
        }
        creditToConsume = credit;
      }
    }

    const willBeUnlockedNew = !!creditToConsume;

    // If regenerate=true and we found an active brand for this domain, update it.
    // Otherwise create a new brand row (duplicate domains are allowed).
    const brand = data.regenerate && existingBrand
      ? await prisma.brand.update({
          where: { id: existingBrand.id },
          data: {
            url: data.url,
            name: data.name,
            description: data.description || null,
            industry: data.industry || null,
            country: data.country || null,
            products: data.products || null,
            crawledContent: data.crawledContent || null,
            brandAliases: data.brandAliases || [],
          },
        })
      : await prisma.brand.create({
          data: {
            userId: user.id,
            url: data.url,
            domain,
            name: data.name,
            description: data.description || null,
            industry: data.industry || null,
            country: data.country || null,
            products: data.products || null,
            crawledContent: data.crawledContent || null,
            brandAliases: data.brandAliases || [],
            isUnlocked: willBeUnlockedNew,
            unlockedAt: willBeUnlockedNew ? new Date() : null,
            isVisible: true,
          },
        });

    if (creditToConsume) {
      await prisma.brandUnlockCredit.update({
        where: { id: creditToConsume.id },
        data: { consumedAt: new Date(), consumedByBrandId: brand.id },
      });
      // "new_brand" payment should grant one immediate full-run credit
      // for the brand created with that payment.
      await prisma.brandReportCredit.upsert({
        where: { stripePaymentIntentId: creditToConsume.stripePaymentIntentId },
        update: {},
        create: {
          brandId: brand.id,
          stripePaymentIntentId: creditToConsume.stripePaymentIntentId,
        },
      });
    }

    // Delete existing categories for clean slate (only reached if new brand or regenerate=true)
    await prisma.category.deleteMany({ where: { brandId: brand.id } });

    // Create categories + prompts
    for (const [idx, cat] of data.categories.entries()) {
      await prisma.category.create({
        data: {
          brandId: brand.id,
          name: cat.name,
          order: idx,
          prompts: {
            create: cat.prompts.map((p, pIdx) => ({
              text: p.text,
              enabled: p.enabled,
              order: pIdx,
            })),
          },
        },
      });
    }

    return Response.json(
      { brand: { id: brand.id, name: brand.name, domain: brand.domain } },
      { status: 201 }
    );
  } catch (err) {
    console.error("[onboarding/complete] DB operation failed:", err);
    return Response.json(
      { error: "Failed to save onboarding data" },
      { status: 500 }
    );
  }
}
