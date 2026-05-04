import { NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { stripe } from "@/lib/stripe";
import {
  BRAND_UNLOCK_PRICE_ID,
  assertPriceConfigured,
  type CheckoutIntent,
} from "@/lib/stripe-plans";
import { prisma } from "@/lib/db";

/**
 * POST /api/stripe/checkout
 * Body: { brandId: string } | { intent: "new_brand" }
 *
 * Creates a Stripe Checkout Session in PAYMENT mode (one-time charge of $29)
 * and returns its URL. The client redirects the browser to that URL.
 *
 * Two flows:
 *   - { brandId }       → unlock an existing locked brand the user owns.
 *                         Webhook flips Brand.isUnlocked = true.
 *   - { intent: "new_brand" } → buy the right to add another brand.
 *                         Webhook creates a BrandUnlockCredit row that
 *                         onboarding redeems on next brand creation.
 */
export async function POST(req: Request) {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let brandId: string | undefined;
  let intent: CheckoutIntent | undefined;
  let resumeReportId: string | undefined;
  try {
    const body = await req.json();
    brandId = typeof body.brandId === "string" ? body.brandId : undefined;
    intent = body.intent === "new_brand" ? "new_brand" : undefined;
    resumeReportId =
      typeof body.resumeReportId === "string" ? body.resumeReportId : undefined;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Exactly one of brandId or intent must be set.
  if ((!brandId && !intent) || (brandId && intent)) {
    return NextResponse.json(
      { error: "Provide exactly one of `brandId` or `intent: \"new_brand\"`" },
      { status: 400 },
    );
  }

  assertPriceConfigured();

  const user = await prisma.user.findUnique({ where: { clerkId } });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // If buying for a specific brand, verify ownership. We DO allow re-payment
  // even if the brand is already unlocked — each $29 grants one fresh
  // BrandReportCredit so the user can run another full LLM analysis.
  if (brandId) {
    const brand = await prisma.brand.findUnique({
      where: { id: brandId },
      select: { id: true, userId: true, isVisible: true },
    });
    if (!brand || !brand.isVisible || brand.userId !== user.id) {
      return NextResponse.json({ error: "Brand not found" }, { status: 404 });
    }
  }

  // If a resume target was provided, validate it's a partial report on this brand.
  // Otherwise we can't safely build the auto-continue success URL.
  if (resumeReportId) {
    if (!brandId) {
      return NextResponse.json(
        { error: "resumeReportId requires brandId" },
        { status: 400 },
      );
    }
    const partial = await prisma.report.findFirst({
      // Only a finished preview can be resumed. A row with status="running"
      // still has placeholder zeros — paying to continue it would be
      // meaningless until the original run finishes.
      where: {
        id: resumeReportId,
        brandId,
        isPartial: true,
        status: "complete",
      },
      select: { id: true },
    });
    if (!partial) {
      return NextResponse.json(
        { error: "Partial report not found" },
        { status: 404 },
      );
    }
  }

  // Get or create a Stripe Customer. Reused across all of this user's purchases.
  let stripeCustomerId = user.stripeCustomerId;
  if (!stripeCustomerId) {
    const clerkUser = await currentUser();
    const customer = await stripe.customers.create({
      email: user.email,
      name: user.name ?? undefined,
      metadata: { userId: user.id, clerkId },
    });
    stripeCustomerId = customer.id;
    await prisma.user.update({
      where: { id: user.id },
      data: { stripeCustomerId },
    });
    void clerkUser;
  }

  const appUrl = new URL(req.url).origin;

  const successUrl = resumeReportId && brandId
    ? `${appUrl}/dashboard/${brandId}/new-report?resume=${resumeReportId}&autostart=1`
    : brandId
    ? `${appUrl}/dashboard/${brandId}?unlocked=1`
    : `${appUrl}/onboarding?credited=1`;
  const cancelUrl = resumeReportId && brandId
    ? `${appUrl}/dashboard/${brandId}/reports/${resumeReportId}?canceled=1`
    : brandId
    ? `${appUrl}/dashboard/${brandId}?canceled=1`
    : `${appUrl}/dashboard?canceled=1`;

  const metadata = {
    userId: user.id,
    clerkId,
    brandId: brandId ?? "",
    intent: intent ?? "unlock_brand",
    resumeReportId: resumeReportId ?? "",
  };

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer: stripeCustomerId,
    line_items: [{ price: BRAND_UNLOCK_PRICE_ID, quantity: 1 }],
    client_reference_id: user.id,
    allow_promotion_codes: true,
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata,
    payment_intent_data: { metadata },
  });

  if (!session.url) {
    return NextResponse.json(
      { error: "Checkout session has no URL" },
      { status: 500 },
    );
  }

  return NextResponse.json({ url: session.url });
}
