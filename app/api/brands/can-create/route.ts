import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { FREE_BRAND_LIMIT } from "@/lib/generation-constants";

/**
 * GET /api/brands/can-create
 *
 * Tells the client whether a new brand can be created right now.
 *   { ok: true } — under the free limit, OR an unredeemed credit exists.
 *   { ok: false, reason: "payment_required" } — must purchase first.
 *
 * Used by the sidebar "Add brand" button and the onboarding flow to decide
 * whether to navigate to /onboarding or to Stripe checkout.
 */
export async function GET() {
  const { userId: clerkId } = await auth();
  if (!clerkId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { clerkId },
    select: { id: true },
  });
  if (!user) {
    // No DB row yet → free brands are still available.
    return Response.json({ ok: true });
  }

  const ownedCount = await prisma.brand.count({ where: { userId: user.id } });
  if (ownedCount < FREE_BRAND_LIMIT) {
    return Response.json({ ok: true });
  }

  const credit = await prisma.brandUnlockCredit.findFirst({
    where: { userId: user.id, consumedAt: null },
    select: { id: true },
  });
  if (credit) {
    return Response.json({ ok: true });
  }

  return Response.json({ ok: false, reason: "payment_required" });
}
