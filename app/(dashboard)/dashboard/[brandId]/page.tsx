import { Suspense } from "react";
import { requireBrandAccess } from "@/lib/auth-guard";
import { DashboardData } from "./data";

interface PageProps {
  params: Promise<{ brandId: string }>;
}

function MetricSkeleton() {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 animate-pulse">
      <div className="h-3 w-20 rounded bg-zinc-100 mb-3" />
      <div className="h-8 w-24 rounded bg-zinc-200" />
      <div className="mt-2 h-3 w-32 rounded bg-zinc-100" />
    </div>
  );
}

function DataSkeleton() {
  return (
    <div className="flex flex-col gap-6 animate-pulse">
      {/* Score + Rank skeleton */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3 rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="h-4 w-28 rounded bg-zinc-200 mb-4" />
          <div className="h-12 w-32 rounded bg-zinc-100 mb-6" />
          <div className="h-[220px] rounded-xl bg-zinc-50" />
        </div>
        <div className="lg:col-span-2 rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="h-4 w-36 rounded bg-zinc-200 mb-4" />
          <div className="h-16 w-16 rounded bg-zinc-100 mb-4" />
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-12 rounded-xl bg-zinc-50" />
            ))}
          </div>
        </div>
      </div>

      {/* Metric cards skeleton */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <MetricSkeleton key={i} />
        ))}
      </div>

      {/* Recent reports skeleton */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5">
        <div className="h-4 w-32 rounded bg-zinc-200 mb-4" />
        <div className="space-y-2">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-12 rounded-xl bg-zinc-50" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default async function BrandDashboardPage({ params }: PageProps) {
  const { brandId } = await params;
  // Ownership verified before any data is fetched.
  const { brand } = await requireBrandAccess(brandId);

  const brandName = brand.name;
  const brandDomain = brand.domain;

  return (
    <div className="flex flex-col gap-0 p-8">
      {/* Brand header */}
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-3">
          {brandDomain && (
            <img
              src={`https://www.google.com/s2/favicons?domain=${brandDomain}&sz=32`}
              alt=""
              width={28}
              height={28}
              className="rounded-md"
            />
          )}
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900">
            {brandName}
          </h1>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2 mt-5 mb-6">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-sm">
          Last 7 Days
          <svg
            className="h-3 w-3 text-zinc-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-400 shadow-sm">
          vs. Previous Period
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-sm">
          Daily
          <svg
            className="h-3 w-3 text-zinc-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </span>
      </div>

      {/* Async data -- streams in via Suspense */}
      <Suspense fallback={<DataSkeleton />}>
        <DashboardData brandId={brandId} />
      </Suspense>
    </div>
  );
}
