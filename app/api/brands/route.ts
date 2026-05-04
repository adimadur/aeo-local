import { auth, currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { crawlSiteV2 } from "@/lib/crawler";
import { CRAWL_PAGES, FREE_BRAND_LIMIT } from "@/lib/generation-constants";

export const maxDuration = 60;

// Ensure user exists in our DB - create from Clerk if not
async function getOrCreateUser(clerkId: string) {
  let user = await prisma.user.findUnique({ where: { clerkId } });
  if (!user) {
    const clerkUser = await currentUser();
    user = await prisma.user.create({
      data: {
        clerkId,
        email: clerkUser?.emailAddresses[0]?.emailAddress ?? "",
        name: [clerkUser?.firstName, clerkUser?.lastName].filter(Boolean).join(" ") || null,
      },
    });
  }
  return user;
}

export async function GET() {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await getOrCreateUser(clerkId);

  const brands = await prisma.brand.findMany({
    where: { userId: user.id, isVisible: true },
    orderBy: { createdAt: "desc" },
  });

  return Response.json({ brands });
}

export async function POST(request: Request) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await getOrCreateUser(clerkId);

  let url: string;
  try {
    const body = await request.json();
    url = body.url;
    if (!url) throw new Error("Missing url");
    new URL(url); // validate
  } catch {
    return Response.json({ error: "Invalid or missing URL" }, { status: 400 });
  }

  // Free / paid enforcement
  // First brand is free (created locked). Every subsequent brand requires
  // an unredeemed BrandUnlockCredit, which the webhook creates after a
  // $29 one-time payment with intent="new_brand".
  const domain = new URL(url).hostname.replace(/^www\./, "");

  let creditToConsume: { id: string; stripePaymentIntentId: string } | null = null;

  // Hidden brands still count for plan limits.
  const ownedCount = await prisma.brand.count({ where: { userId: user.id } });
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
            "Adding another brand requires a one-time $29 payment. Visit /pricing to purchase a brand unlock.",
        },
        { status: 402 },
      );
    }
    creditToConsume = credit;
  }

  // Crawl + create
  const crawl = await crawlSiteV2(url, CRAWL_PAGES);
  if (!crawl.ok) {
    const errorByReason: Record<string, string> = {
      not_shopify:
        "We couldn't recognise the platform on this site. Try a different URL.",
      sitemap_empty:
        "We reached the site but found no products or categories in its sitemap.",
      api_blocked_and_no_sitemap:
        "This website blocked our crawler and has no public sitemap.",
      fetch_failed:
        "We couldn't analyze this website because it blocks automated access (robots/sitemap restrictions). Please try another website URL.",
    };
    return Response.json(
      {
        error: errorByReason[crawl.reason] || "Could not crawl this URL.",
        reason: crawl.reason,
      },
      { status: 422 },
    );
  }

  const aeoProfile = crawl.profile;
  const profile = {
    url: aeoProfile.url,
    domain: aeoProfile.domain || domain,
    siteName: aeoProfile.brandName,
    description: aeoProfile.description,
  };

  // If we're consuming a credit, the new brand is born unlocked.
  // Otherwise (first brand, no payment) it's locked by default.
  const willBeUnlocked = !!creditToConsume;

  const brand = await prisma.brand.create({
    data: {
      userId: user.id,
      url: profile.url,
      domain: profile.domain,
      name: profile.siteName,
      description: profile.description || null,
      isUnlocked: willBeUnlocked,
      unlockedAt: willBeUnlocked ? new Date() : null,
      isVisible: true,
    },
  });

  if (creditToConsume) {
    await prisma.brandUnlockCredit.update({
      where: { id: creditToConsume.id },
      data: { consumedAt: new Date(), consumedByBrandId: brand.id },
    });
    // "new_brand" purchase should immediately allow one full run on the
    // newly created brand, so mirror that purchase into a run credit.
    await prisma.brandReportCredit.upsert({
      where: { stripePaymentIntentId: creditToConsume.stripePaymentIntentId },
      update: {},
      create: {
        brandId: brand.id,
        stripePaymentIntentId: creditToConsume.stripePaymentIntentId,
      },
    });
  }

  return Response.json({ brand }, { status: 201 });
}
