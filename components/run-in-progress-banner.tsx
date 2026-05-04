"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { revalidateBrandCache } from "@/app/(dashboard)/dashboard/[brandId]/actions";

interface StatusResponse {
  id: string;
  status: "running" | "complete" | "failed";
  startedAt: string;
  failureReason: string | null;
}

const POLL_INTERVAL_MS = 3000;
const SUCCESS_DISMISS_MS = 8000;

type FinishState =
  | { kind: "complete" }
  | { kind: "failed"; reason: string | null };

export function RunInProgressBanner({
  reportId,
  brandId,
  startedAt,
}: {
  reportId: string;
  brandId: string;
  startedAt: string;
}) {
  // brandId is captured for both the detail-page link and the
  // revalidateBrandCache Server Action call on completion.
  const router = useRouter();
  const pathname = usePathname();
  const [now, setNow] = useState(() => Date.now());
  const [finish, setFinish] = useState<FinishState | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const cancelledRef = useRef(false);
  const refreshedRef = useRef(false);

  const detailPath = `/dashboard/${brandId}/reports/${reportId}`;
  // On the running report's own detail page, ReportRunningView already
  // renders a full-bleed "Generating…" view — banner would duplicate it.
  const isOnDetailPage = pathname === detailPath;

  // Elapsed ticker — only runs while the banner is in the "running" state.
  useEffect(() => {
    if (finish) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [finish]);

  // Poll the status endpoint. On the first transition out of "running" we
  // flip to a local finish state (so the UI updates instantly regardless of
  // whether router.refresh() propagates through the server tree) AND fire
  // router.refresh() once as a best-effort sync for sibling pages like the
  // dashboard overview.
  useEffect(() => {
    if (finish) return;
    cancelledRef.current = false;

    async function poll() {
      while (!cancelledRef.current) {
        try {
          const res = await fetch(`/api/reports/${reportId}/status`, {
            cache: "no-store",
          });
          if (res.ok) {
            const data = (await res.json()) as StatusResponse;
            if (data.status === "complete") {
              setFinish({ kind: "complete" });
              if (!refreshedRef.current) {
                refreshedRef.current = true;
                // Server Action → sends cache-invalidation headers so the
                // sidebar's prefetched Overview/Insights/etc. payloads in
                // the client Router Cache are busted too, not just the
                // current page. router.refresh() alone only covers the
                // current segment.
                revalidateBrandCache(brandId).catch(() => {});
                router.refresh();
              }
              return;
            }
            if (data.status === "failed") {
              setFinish({ kind: "failed", reason: data.failureReason });
              if (!refreshedRef.current) {
                refreshedRef.current = true;
                revalidateBrandCache(brandId).catch(() => {});
                router.refresh();
              }
              return;
            }
          } else if (res.status === 404) {
            // Row gone — treat as "nothing to show" and let the layout
            // re-render handle the rest.
            setDismissed(true);
            return;
          }
        } catch {
          // Network hiccup; keep polling.
        }
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      }
    }

    poll();
    return () => {
      cancelledRef.current = true;
    };
  }, [reportId, router, finish]);

  // Auto-dismiss the green "Report ready" banner after ~8s. Failed stays
  // until the user navigates or dismisses manually — they should see the
  // error long enough to decide what to do.
  useEffect(() => {
    if (finish?.kind !== "complete") return;
    const id = setTimeout(() => setDismissed(true), SUCCESS_DISMISS_MS);
    return () => clearTimeout(id);
  }, [finish]);

  if (dismissed) return null;
  if (isOnDetailPage) return null;

  if (finish?.kind === "complete") {
    return (
      <div className="border-b border-emerald-200 bg-emerald-50/90 backdrop-blur">
        <div className="flex items-center gap-3 px-6 py-2.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
            <svg
              className="h-3 w-3"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={3}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M5 13l4 4L19 7"
              />
            </svg>
          </span>
          <p className="flex-1 text-sm font-semibold text-emerald-900">
            Report ready
          </p>
          <Link
            href={detailPath}
            className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
          >
            View report →
          </Link>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss"
            className="shrink-0 rounded-md p-1 text-emerald-700 transition-colors hover:bg-emerald-100"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  if (finish?.kind === "failed") {
    return (
      <div className="border-b border-red-200 bg-red-50/90 backdrop-blur">
        <div className="flex items-center gap-3 px-6 py-2.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-500 text-white">
            <svg
              className="h-3 w-3"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={3}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </span>
          <p className="flex-1 text-sm text-red-900">
            <span className="font-semibold">Report failed</span>
            {finish.reason && (
              <span className="ml-2 text-xs text-red-700">{finish.reason}</span>
            )}
          </p>
          <Link
            href={`/dashboard/${brandId}/new-report`}
            className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700"
          >
            Run again
          </Link>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss"
            className="shrink-0 rounded-md p-1 text-red-700 transition-colors hover:bg-red-100"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  // Running state
  const started = new Date(startedAt).getTime();
  const elapsedSec = Math.max(0, Math.floor((now - started) / 1000));
  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const elapsedLabel = `${mins}:${secs.toString().padStart(2, "0")}`;

  return (
    <div className="border-b border-blue-200 bg-blue-50/80 backdrop-blur">
      <div className="flex items-center gap-3 px-6 py-2.5">
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-500" />
        </span>
        <p className="flex-1 text-sm text-blue-900">
          <span className="font-semibold">Report generating…</span>
          <span className="ml-2 font-mono text-xs text-blue-700">
            {elapsedLabel}
          </span>
          <span className="ml-2 text-xs text-blue-700">
            Safe to keep browsing — this updates automatically when it finishes.
          </span>
        </p>
        <Link
          href={detailPath}
          className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
        >
          View progress →
        </Link>
      </div>
    </div>
  );
}
