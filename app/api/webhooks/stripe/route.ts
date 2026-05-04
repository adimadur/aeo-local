import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { headers } from "next/headers";
import { revalidateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { stripe } from "@/lib/stripe";
import { brandCacheTag, userCacheTag } from "@/lib/auth-guard";
import { prisma } from "@/lib/db";
import { logError } from "@/lib/error-log";

// Concurrent webhook deliveries can both pass a `findUnique` idempotency
// check and then race on `create`. The unique constraint on
// `stripePaymentIntentId` makes one of them throw P2002 — which is the
// idempotent success we wanted, not an error worth retrying.
function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

// Tag every log line with which Vercel deployment is processing the event so
// we can tell aeo.codepup.ai vs aeo-local-adi.vercel.app apart in shared logs.

/**
 * POST /api/webhooks/stripe
 *
 * One-time payment ($29). We handle exactly one event:
 *
 *   checkout.session.completed (mode === "payment")
 *     metadata.intent === "unlock_brand" + metadata.brandId
 *       → Always create a BrandReportCredit (one full LLM run).
 *       → On the FIRST payment for the brand, also flip Brand.isUnlocked=true
 *         so viewing access (Insights/Sentiment/Citations/PDF) stays unlocked
 *         forever. Subsequent payments only top up run credits.
 *     metadata.intent === "new_brand"
 *       → BrandUnlockCredit row (consumed later by /api/brands POST).
 *
 * Everything else is acknowledged with 200 and ignored.
 *
 * Hardening:
 *   - Verify signature against raw body using STRIPE_WEBHOOK_SECRET
 *   - Idempotency via @unique on stripePaymentIntentId
 *   - Return 200 on "user not found" to stop infinite retries, but log loudly
 */

// Webhook handlers must run on Node (not Edge) to read the raw body for signature verification.
export const runtime = "nodejs";

const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;

export async function POST(req: Request) {
  if (!WEBHOOK_SECRET) {
    console.error("[stripe-webhook] STRIPE_WEBHOOK_SECRET is not set");
    return new NextResponse("Webhook secret not configured", { status: 500 });
  }

  const signature = (await headers()).get("stripe-signature");
  if (!signature) {
    return new NextResponse("Missing stripe-signature header", { status: 400 });
  }

  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, WEBHOOK_SECRET);
  } catch (err) {
    await logError({
      phase: "stripe-webhook",
      err,
      provider: "stripe",
      context: { hint: "signature verification failed" },
    });
    return new NextResponse("Invalid signature", { status: 400 });
  }

  try {
    if (event.type === "checkout.session.completed") {
      await handleCheckoutCompleted(event.data.object);
    }
    // All other events are intentionally ignored.
  } catch (err) {
    // If our DB work fails, ask Stripe to retry.
    await logError({
      phase: "stripe-webhook",
      severity: "fatal",
      err,
      provider: "stripe",
      context: { eventType: event.type, eventId: event.id },
    });
    return new NextResponse("Webhook handler failed", { status: 500 });
  }

  return NextResponse.json({ received: true });
}

/* ─── Handler ────────────────────────────────────────────────────────── */

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  // Tag every log with which deployment is processing this event so we can
  // tell aeo.codepup.ai vs aeo-local-adi.vercel.app apart in shared logs.
  const deployment = {
    vercelUrl: process.env.VERCEL_URL ?? null,
    commitSha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
  };
  const sessionSnapshot = {
    sessionId: session.id,
    mode: session.mode,
    paymentStatus: session.payment_status,
    paymentIntentRaw:
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent === null
          ? null
          : (session.payment_intent?.id ?? "object_without_id"),
    amountTotal: session.amount_total,
    currency: session.currency,
    intent: session.metadata?.intent ?? null,
    deployment,
  };
  console.log("[stripe-webhook] checkout.session.completed received", sessionSnapshot);

  if (session.mode !== "payment") {
    console.log("[stripe-webhook] skip: mode is not 'payment'", sessionSnapshot);
    return;
  }

  const isPaid = session.payment_status === "paid";
  // 100% off promo code → no charge, no PaymentIntent, but the customer
  // still completed checkout and should get the unlock.
  const isFree = session.payment_status === "no_payment_required";
  if (!isPaid && !isFree) {
    console.log(
      "[stripe-webhook] skip: payment_status is neither 'paid' nor 'no_payment_required'",
      sessionSnapshot,
    );
    return;
  }

  // Idempotency key stored on BrandReportCredit/BrandUnlockCredit.
  // Real payment → pi_xxx. Free promo → free_<sessionId> (cs_* is globally
  // unique and stable per session, so it serves the same role).
  let paymentIntentId: string;
  if (isPaid) {
    const pi =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id;
    if (!pi) {
      await logError({
        phase: "stripe-webhook",
        err: "checkout.session.completed missing payment_intent",
        provider: "stripe",
        context: sessionSnapshot,
      });
      return;
    }
    paymentIntentId = pi;
  } else {
    paymentIntentId = `free_${session.id}`;
  }
  console.log("[stripe-webhook] resolved idempotency key", {
    ...sessionSnapshot,
    paymentIntentId,
    branch: isPaid ? "paid" : "free",
  });

  const userId = session.metadata?.userId ?? "";
  const brandId = session.metadata?.brandId ?? "";
  const intent = session.metadata?.intent ?? "";

  if (!userId) {
    await logError({
      phase: "stripe-webhook",
      severity: "warn",
      err: "session missing metadata.userId",
      provider: "stripe",
      context: { sessionId: session.id, paymentIntentId },
    });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, clerkId: true },
  });
  if (!user) {
    await logError({
      phase: "stripe-webhook",
      severity: "warn",
      err: `no user for userId ${userId}`,
      provider: "stripe",
      userId,
      context: { sessionId: session.id, paymentIntentId },
    });
    return;
  }

  if (intent === "unlock_brand" && brandId) {
    await unlockBrand({
      userId: user.id,
      brandId,
      paymentIntentId,
    });
    revalidateTag(brandCacheTag(brandId), { expire: 0 });
    revalidateTag(userCacheTag(user.clerkId), { expire: 0 });
    console.log("[stripe-webhook] unlock_brand done", {
      sessionId: session.id,
      paymentIntentId,
      userId: user.id,
      brandId,
    });
    return;
  }

  if (intent === "new_brand") {
    await grantBrandCredit({
      userId: user.id,
      paymentIntentId,
    });
    revalidateTag(userCacheTag(user.clerkId), { expire: 0 });
    console.log("[stripe-webhook] new_brand credit granted", {
      sessionId: session.id,
      paymentIntentId,
      userId: user.id,
    });
    return;
  }

  await logError({
    phase: "stripe-webhook",
    severity: "warn",
    err: `unrecognized intent="${intent}" — ignoring`,
    provider: "stripe",
    userId: user.id,
    brandId: brandId || undefined,
    context: { sessionId: session.id, paymentIntentId, intent },
  });
}

/* ─── Idempotent writes ──────────────────────────────────────────────── */

async function unlockBrand(args: {
  userId: string;
  brandId: string;
  paymentIntentId: string;
}) {
  // Verify ownership — protects against tampered metadata.
  const existing = await prisma.brand.findFirst({
    where: { id: args.brandId, userId: args.userId },
    select: { id: true, isUnlocked: true },
  });
  if (!existing) {
    await logError({
      phase: "stripe-webhook",
      severity: "warn",
      err: `brand ${args.brandId} not owned by user ${args.userId} — possible metadata tampering`,
      provider: "stripe",
      userId: args.userId,
      brandId: args.brandId,
      context: { paymentIntentId: args.paymentIntentId },
    });
    return;
  }

  // Idempotency: stripePaymentIntentId is @unique on BrandReportCredit, so
  // duplicate deliveries either no-op via the pre-check OR (under a race
  // between concurrent deliveries) collide on insert and we treat the
  // resulting P2002 as success.
  const alreadyCredited = await prisma.brandReportCredit.findUnique({
    where: { stripePaymentIntentId: args.paymentIntentId },
    select: { id: true },
  });
  if (alreadyCredited) return;

  try {
    await prisma.brandReportCredit.create({
      data: {
        brandId: args.brandId,
        stripePaymentIntentId: args.paymentIntentId,
      },
    });
  } catch (err) {
    if (isUniqueViolation(err)) return;
    throw err;
  }

  // First payment for this brand also unlocks viewing forever.
  if (!existing.isUnlocked) {
    await prisma.brand.update({
      where: { id: args.brandId },
      data: {
        isUnlocked: true,
        unlockedAt: new Date(),
        stripePaymentIntentId: args.paymentIntentId,
      },
    });
  }
}

async function grantBrandCredit(args: {
  userId: string;
  paymentIntentId: string;
}) {
  // @unique on stripePaymentIntentId makes this idempotent: serial replays
  // no-op via the pre-check, concurrent replays no-op via the P2002 catch.
  const existing = await prisma.brandUnlockCredit.findUnique({
    where: { stripePaymentIntentId: args.paymentIntentId },
  });
  if (existing) return;

  try {
    await prisma.brandUnlockCredit.create({
      data: {
        userId: args.userId,
        stripePaymentIntentId: args.paymentIntentId,
      },
    });
  } catch (err) {
    if (isUniqueViolation(err)) return;
    throw err;
  }
}