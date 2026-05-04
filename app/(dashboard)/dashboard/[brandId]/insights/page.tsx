import { Suspense } from "react";
import { InsightsData } from "./data";
import { PlanGateServer } from "@/components/plan-gate-server";
import { requireBrandAccess } from "@/lib/auth-guard";

interface PageProps {
  params: Promise<{ brandId: string }>;
}

function InsightsSkeleton() {
  return (
    <div className="flex flex-col gap-6 animate-pulse">
      {/* Provider cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="h-2.5 w-16 rounded bg-zinc-100 mb-3" />
            <div className="h-10 w-20 rounded bg-zinc-200 mb-1" />
            <div className="h-2.5 w-20 rounded bg-zinc-100" />
            <div className="mt-4 pt-4 border-t border-zinc-100 flex gap-4">
              {[...Array(3)].map((_, j) => (
                <div key={j}>
                  <div className="h-4 w-8 rounded bg-zinc-200 mb-1" />
                  <div className="h-2.5 w-12 rounded bg-zinc-100" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {/* Bar chart */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="h-4 w-40 rounded bg-zinc-200 mb-4" />
        <div className="h-[200px] rounded-xl bg-zinc-50" />
      </div>
    </div>
  );
}

export default async function InsightsPage({ params }: PageProps) {
  const { brandId } = await params;
  // Ownership + brand-unlock check resolved server-side. Data is not fetched if gated.
  const { limits } = await requireBrandAccess(brandId);
  const allowed = limits.showInsightsPage;

  return (
    <div className="flex flex-col gap-6 p-8 max-w-5xl">
      {/* Static shell — renders instantly */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Answer Engine Insights
        </h1>
        <p className="text-sm text-zinc-500">
          Provider performance across all reports
        </p>
      </div>

      <PlanGateServer allowed={allowed} feature="insights" brandId={brandId}>
        <Suspense fallback={<InsightsSkeleton />}>
          <InsightsData brandId={brandId} />
        </Suspense>
      </PlanGateServer>
    </div>
  );
}
