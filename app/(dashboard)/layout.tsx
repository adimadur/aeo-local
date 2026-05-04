import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getUserWithBrands } from "@/lib/queries";
import { requireUser } from "@/lib/auth-guard";
import { FREE_BRAND_LIMIT } from "@/lib/generation-constants";
import { DashboardShell } from "./shell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Fast path: Clerk auth guard runs first (no DB). If not authed, redirect.
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect("/sign-in");

  // Parallel: ensure user row + brand list (cached within-render).
  let [authedUser, userWithBrands] = await Promise.all([
    requireUser(),
    getUserWithBrands(clerkId),
  ]);
  let brands = userWithBrands?.brands ?? [];

  // First-time users: Clerk session exists but our DB row doesn't.
  if (!authedUser) {
    const clerkUser = await currentUser();
    if (!clerkUser) redirect("/sign-in");

    const created = await prisma.user.upsert({
      where: { clerkId },
      update: {},
      create: {
        clerkId,
        email: clerkUser.emailAddresses[0]?.emailAddress ?? "",
        name:
          [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") ||
          null,
      },
      include: {
        brands: {
          where: { isVisible: true },
          orderBy: { createdAt: "asc" },
          select: { id: true, name: true, domain: true, isUnlocked: true },
        },
      },
    });
    brands = created.brands;
    authedUser = await requireUser();
  }

  if (brands.length === 0) redirect("/onboarding");

  // First FREE_BRAND_LIMIT brands are free; beyond that requires an unconsumed
  // BrandUnlockCredit. Count all owned brands (including hidden ones) so
  // soft-delete cannot bypass payment gating.
  let canCreateAnotherBrand = true;
  const ownedCount = await prisma.brand.count({ where: { userId: authedUser.id } });
  if (ownedCount >= FREE_BRAND_LIMIT) {
    const credit = await prisma.brandUnlockCredit.findFirst({
      where: { userId: authedUser.id, consumedAt: null },
      select: { id: true },
    });
    canCreateAnotherBrand = !!credit;
  }

  return (
    <DashboardShell
      brands={brands.map((b) => ({
        id: b.id,
        name: b.name,
        domain: b.domain,
        isUnlocked: b.isUnlocked,
      }))}
      canCreateAnotherBrand={canCreateAnotherBrand}
    >
      {children}
    </DashboardShell>
  );
}
