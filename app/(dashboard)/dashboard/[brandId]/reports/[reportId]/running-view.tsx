"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { revalidateBrandCache } from "@/app/(dashboard)/dashboard/[brandId]/actions";

interface StatusResponse {
  id: string;
  status: "running" | "complete" | "failed";
  isPartial: boolean;
  startedAt: string;
  updatedAt: string;
  failureReason: string | null;
}

const POLL_INTERVAL_MS = 3000;

export function ReportRunningView({
  reportId,
  brandId,
  startedAt,
}: {
  reportId: string;
  brandId: string;
  startedAt: string;
}) {
  // brandId used for the Server Action that busts the client Router Cache
  // for every page under this brand's layout on completion.
  const router = useRouter();
  // Elapsed ticker — pure UI, cheap.
  const [now, setNow] = useState(() => Date.now());
  // Failure surfaced mid-poll (run transitioned to 'failed'). Distinguish
  // from still-running so we show a proper error panel without needing a
  // full router refresh first.
  const [failure, setFailure] = useState<{ reason: string | null } | null>(null);
  const pollingRef = useRef(true);

  useEffect(() => {
    const tickTimer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tickTimer);
  }, []);

  useEffect(() => {
    pollingRef.current = true;
    let cancelled = false;

    async function poll() {
      while (pollingRef.current && !cancelled) {
        try {
          const res = await fetch(`/api/reports/${reportId}/status`, {
            cache: "no-store",
          });
          if (!res.ok) {
            router.refresh();
            return;
          }
          const data = (await res.json()) as StatusResponse;
          if (data.status === "complete") {
            // Server Action busts the client Router Cache for every page
            // under the brand layout (including this detail route) via the
            // response's cache-invalidation headers. router.refresh() on
            // its own only clears the current segment and can race with
            // sibling prefetches in dev.
            await revalidateBrandCache(brandId).catch(() => {});
            router.refresh();
            return;
          }
          if (data.status === "failed") {
            setFailure({ reason: data.failureReason });
            return;
          }
        } catch {
          // Transient network error — just keep polling.
        }
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      }
    }

    poll();
    return () => {
      cancelled = true;
      pollingRef.current = false;
    };
  }, [reportId, brandId, router]);

  const started = new Date(startedAt).getTime();
  const elapsedSec = Math.max(0, Math.floor((now - started) / 1000));
  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const elapsedLabel = `${mins}:${secs.toString().padStart(2, "0")}`;

  if (failure) {
    return (
      <div className="mx-auto max-w-2xl p-8">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-8">
          <h1 className="text-lg font-semibold text-red-900">
            Report generation failed
          </h1>
          <p className="mt-2 text-sm text-red-700">
            {failure.reason ?? "An unexpected error occurred."}
          </p>
          <div className="mt-6 flex gap-2">
            <Link
              href={`/dashboard/${brandId}/new-report`}
              className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
            >
              Run again
            </Link>
            <Link
              href={`/dashboard/${brandId}/reports`}
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
            >
              Back to reports
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl p-8">
      <div className="rounded-2xl border border-zinc-200 bg-white p-10">
        <div className="flex items-start gap-4">
          <div className="relative mt-1 flex h-3 w-3 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-blue-500" />
          </div>
          <div className="flex-1">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900">
              Generating your report…
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Crawling the site, querying ChatGPT, Gemini, and Perplexity, then
              analyzing the results. This usually takes 2–5 minutes.
            </p>
            <div className="mt-5 flex items-center gap-4">
              <div className="rounded-xl bg-zinc-50 px-4 py-2 ring-1 ring-inset ring-zinc-200">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                  Elapsed
                </div>
                <div className="font-mono text-sm font-semibold text-zinc-900">
                  {elapsedLabel}
                </div>
              </div>
              <p className="text-xs text-zinc-400">
                Safe to navigate away — the run keeps going. This page updates
                automatically when it finishes.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
