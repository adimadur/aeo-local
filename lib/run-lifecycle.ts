import { prisma } from "./db";

/**
 * A `Report.status === "running"` row whose `updatedAt` is older than this
 * is considered orphaned: the Vercel function that owned the run either
 * exceeded `maxDuration` (5 min on `/api/report`) or crashed without
 * reaching the error handler that would have written `"failed"`. The
 * margin above 5 min accounts for final DB writes + cache invalidations
 * on a slow but legitimate completion.
 */
export const RUN_TIMEOUT_MS = 6 * 60 * 1000;

/**
 * Mark orphaned `"running"` rows as `"failed"`. Every UI read path that
 * branches on `status === "running"` should call this first, so a dead
 * run doesn't show up as perpetually in-flight.
 *
 * Passing `reportId` scopes the sweep to one row (cheapest — e.g. the
 * status poll endpoint). Passing `brandId` scopes to a brand (layouts,
 * redirect guards). Passing neither sweeps everything (background cron,
 * if we ever add one).
 */
export async function sweepOrphanedRuns(
  filter: { reportId?: string; brandId?: string } = {},
) {
  const where = {
    status: "running",
    updatedAt: { lt: new Date(Date.now() - RUN_TIMEOUT_MS) },
    ...(filter.reportId ? { id: filter.reportId } : {}),
    ...(filter.brandId ? { brandId: filter.brandId } : {}),
  };

  const result = await prisma.report.updateMany({
    where,
    data: { status: "failed", failureReason: "orphaned_run" },
  });

  return result.count;
}
