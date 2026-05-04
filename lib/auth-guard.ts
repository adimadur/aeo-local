import { cache } from "react";
import { unstable_cache } from "next/cache";
import { auth } from "@clerk/nextjs/server";
import { notFound, redirect } from "next/navigation";
import { prisma } from "./db";
import {
  getBrandLimits,
  type BrandAccess,
  type BrandLimits,
} from "./brand-access";

/**
 * Server-side authorization helpers.
 *
 * Every dashboard URL contains a brandId the user could tamper with.
 * These helpers are the single place that verifies "does the current Clerk
 * user actually own this resource?".
 *
 * RULES:
 *   - Every server component that reads brand/report data MUST start by
 *     calling requireBrandAccess(brandId) or requireReportAccess(reportId).
 *   - Every mutating API route MUST call requireUser() (+ ownership check
 *     if the request references a brand/report).
 *   - Never pass a brandId from the client to a query without going through
 *     one of these first.
 *
 * Brand-level unlock model: post-payment Brand.isUnlocked drives all viewing
 * gates. The user row only carries identity + Stripe customer link.
 */

export interface AuthedUser {
  id: string;          // internal User.id (cuid)
  clerkId: string;
  email: string;
  name: string | null;
  stripeCustomerId: string | null;
}

const CACHED_USER_TTL_SECONDS = 30;

function cachedUserByClerkId(clerkId: string) {
  return unstable_cache(
    async () => {
      return prisma.user.findUnique({
        where: { clerkId },
        select: {
          id: true,
          clerkId: true,
          email: true,
          name: true,
          stripeCustomerId: true,
        },
      });
    },
    ["user-by-clerk-id", clerkId],
    {
      revalidate: CACHED_USER_TTL_SECONDS,
      tags: [`user:${clerkId}`],
    },
  )();
}

/**
 * Tag used when revalidating user state after webhook updates.
 * Call `revalidateTag(userCacheTag(clerkId))` from the Stripe webhook.
 */
export function userCacheTag(clerkId: string): string {
  return `user:${clerkId}`;
}

export function brandCacheTag(brandId: string): string {
  return `brand:${brandId}`;
}

export const requireUser = cache(async (): Promise<AuthedUser> => {
  const { userId: clerkId } = await auth();
  if (!clerkId) redirect("/sign-in");

  const user = await cachedUserByClerkId(clerkId);
  if (!user) redirect("/sign-in");

  return {
    id: user.id,
    clerkId: user.clerkId,
    email: user.email,
    name: user.name,
    stripeCustomerId: user.stripeCustomerId,
  };
});

/**
 * For API routes — returns null instead of redirecting so the caller can
 * emit a JSON error.
 */
export async function getAuthedUser(): Promise<AuthedUser | null> {
  const { userId: clerkId } = await auth();
  if (!clerkId) return null;
  const user = await cachedUserByClerkId(clerkId);
  if (!user) return null;
  return {
    id: user.id,
    clerkId: user.clerkId,
    email: user.email,
    name: user.name,
    stripeCustomerId: user.stripeCustomerId,
  };
}

const cachedBrandById = (brandId: string) =>
  unstable_cache(
    async () => {
      return prisma.brand.findUnique({
        where: { id: brandId },
        select: {
          id: true,
          userId: true,
          url: true,
          domain: true,
          name: true,
          description: true,
          industry: true,
          products: true,
          country: true,
          crawledContent: true,
          brandAliases: true,
          isUnlocked: true,
          unlockedAt: true,
          isVisible: true,
        },
      });
    },
    ["brand-by-id", brandId],
    { revalidate: 60, tags: [`brand:${brandId}`] },
  )();

export type BrandForAuth = {
  id: string;
  userId: string;
  url: string;
  domain: string;
  name: string;
  description: string | null;
  industry: string | null;
  products: string | null;
  country: string | null;
  crawledContent: string | null;
  brandAliases: unknown; // Json
  isUnlocked: boolean;
  unlockedAt: Date | null;
  isVisible: boolean;
};

export interface BrandAccessResult {
  brand: BrandForAuth;
  user: AuthedUser;
  brandAccess: BrandAccess;
  limits: BrandLimits;
}

export const requireBrandAccess = cache(
  async (brandId: string): Promise<BrandAccessResult> => {
    const [user, brand] = await Promise.all([
      requireUser(),
      cachedBrandById(brandId),
    ]);
    if (!brand || !brand.isVisible || brand.userId !== user.id) notFound();
    return {
      brand,
      user,
      brandAccess: { isUnlocked: brand.isUnlocked },
      limits: getBrandLimits(brand.isUnlocked),
    };
  },
);

/**
 * Same, but for API routes — returns null instead of throwing notFound().
 */
export async function getBrandAccess(
  brandId: string,
): Promise<BrandAccessResult | null> {
  const [user, brand] = await Promise.all([
    getAuthedUser(),
    cachedBrandById(brandId),
  ]);
  if (!user) return null;
  if (!brand || !brand.isVisible || brand.userId !== user.id) return null;
  return {
    brand,
    user,
    brandAccess: { isUnlocked: brand.isUnlocked },
    limits: getBrandLimits(brand.isUnlocked),
  };
}

/**
 * Stricter variant: 404s if the brand exists but isn't paid for.
 * Use on endpoints that must reject locked brands outright (PDF download).
 */
export const requireUnlockedBrand = cache(
  async (brandId: string): Promise<BrandAccessResult> => {
    const result = await requireBrandAccess(brandId);
    if (!result.brand.isUnlocked) notFound();
    return result;
  },
);
