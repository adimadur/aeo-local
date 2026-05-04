"use server";

import { revalidatePath } from "next/cache";
import { requireBrandAccess } from "@/lib/auth-guard";

/**
 * Invalidate the client Router Cache for every page under this brand's
 * layout. Called by the run-in-progress banner when polling detects a run
 * has finished.
 *
 * Why a Server Action (and not a Route Handler call)? When `revalidatePath`
 * runs inside a Server Action, Next.js includes cache-invalidation headers
 * in the response so the browser's Router Cache busts the relevant
 * segments. From a Route Handler (like our streaming `/api/report`) only
 * the server cache is invalidated — prefetched RSC payloads sitting in the
 * client cache (e.g. the sidebar's prefetch of Overview) stay stale until
 * the TTL expires.
 *
 * The `"layout"` second argument cascades the invalidation across every
 * page under the brand layout — Overview, Insights, Prompts, Citations,
 * Sentiment, Reports, etc. — so the next sidebar click is guaranteed fresh.
 */
export async function revalidateBrandCache(brandId: string) {
  // Ownership gate — prevents a caller from forcing cache refreshes on
  // brands they don't own. Cheap (same cached query the layout uses).
  await requireBrandAccess(brandId);
  revalidatePath(`/dashboard/${brandId}`, "layout");
}
