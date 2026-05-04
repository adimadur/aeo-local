import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { FREE_BRAND_LIMIT } from "@/lib/generation-constants";
import { OnboardingClient } from "./client";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ add?: string; credited?: string }>;
}) {
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect("/sign-in");

  const params = await searchParams;

  const user = await prisma.user.findUnique({
    where: { clerkId },
    include: {
      brands: { where: { isVisible: true }, take: 1, orderBy: { createdAt: "asc" } },
    },
  });

  // Returning user with a brand and not trying to add another → bounce to their dashboard.
  if (!params.add && !params.credited && user && user.brands.length > 0) {
    redirect(`/dashboard/${user.brands[0].id}`);
  }

  // Adding another brand: free up to FREE_BRAND_LIMIT, then requires an
  // unredeemed BrandUnlockCredit. Use a count query (the include above has
  // take:1 so we can't trust .length for this check).
  if ((params.add || params.credited) && user) {
    const ownedCount = await prisma.brand.count({
      where: { userId: user.id },
    });
    if (ownedCount >= FREE_BRAND_LIMIT && !params.credited) {
      const credit = await prisma.brandUnlockCredit.findFirst({
        where: { userId: user.id, consumedAt: null },
        select: { id: true },
      });
      if (!credit) {
        // No credit → force payment. Sidebar normally handles this client-side,
        // but if the user landed here directly we redirect them.
        redirect("/dashboard/billing?need_payment=1");
      }
    }
  }

  return <OnboardingClient clerkId={clerkId} />;
}
