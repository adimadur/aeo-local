import { cache } from "react";
import { unstable_cache } from "next/cache";
import { prisma } from "./db";

// Layer 1: React.cache — deduplicates within a single server render
// Layer 2: unstable_cache — caches across requests with TTL (shared between users viewing same brand)

// Brand data changes rarely — cache for 5 minutes
export const getBrand = cache(async (brandId: string) => {
  return getCachedBrand(brandId);
});

const getCachedBrand = unstable_cache(
  async (brandId: string) => {
    return prisma.brand.findFirst({ where: { id: brandId, isVisible: true } });
  },
  ["brand"],
  { revalidate: 300 } // 5 minutes
);

// Reports — NOT cross-request cached. Reports are mutated mid-lifecycle
// (running → complete, preview → full continuation), and Next 16's
// `revalidateTag` from a streaming Route Handler isn't reliable enough
// to keep `unstable_cache` entries fresh — we kept seeing stale 87%/92%
// scores after a continuation that had written 94% to the row. Single-
// row Postgres lookups are 1-5ms; not worth the staleness risk.
//
// `React.cache` still dedupes within a single render, which is the only
// caching layer we actually need at current traffic.
//
// INCLUDES in-flight rows (status="running") and failed rows — the reports
// list page needs these to render "Generating"/"Failed" badges. Analytics
// pages that aggregate metrics should use `getCompletedBrandReports` so
// placeholder zeros on incomplete rows never pollute charts/totals.
export const getBrandReports = cache(async (brandId: string) => {
  const reports = await prisma.report.findMany({
    where: { brandId },
    orderBy: { createdAt: "desc" },
  });
  return reports.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    startedAt: (r.startedAt ?? r.createdAt).toISOString(),
    updatedAt: (r.updatedAt ?? r.createdAt).toISOString(),
  }));
});

// Same data shape, filtered to status="complete". Use this for every
// dashboard surface that reads numbers off a report.
export const getCompletedBrandReports = cache(async (brandId: string) => {
  const all = await getBrandReports(brandId);
  return all.filter((r) => r.status === "complete");
});

// Individual report — fresh DB read per request, deduped via React.cache.
export const getReport = cache(async (reportId: string) => {
  const report = await prisma.report.findUnique({
    where: { id: reportId },
  });
  if (!report) return null;
  return {
    ...report,
    createdAt: report.createdAt.toISOString(),
    startedAt: (report.startedAt ?? report.createdAt).toISOString(),
    updatedAt: (report.updatedAt ?? report.createdAt).toISOString(),
  };
});

// User with brands — used by the layout sidebar.
// NO cross-request cache — brand list must always be fresh.
export const getUserWithBrands = cache(async (clerkId: string) => {
  return prisma.user.findUnique({
    where: { clerkId },
    include: {
      brands: {
        where: { isVisible: true },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, domain: true, isUnlocked: true },
      },
    },
  });
});
