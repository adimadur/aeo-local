import { Suspense } from "react";
import { CitationsData } from "./data";
import { PlanGateServer } from "@/components/plan-gate-server";
import { requireBrandAccess } from "@/lib/auth-guard";

interface PageProps {
  params: Promise<{ brandId: string }>;
}

function CitationsSkeleton() {
  return (
    <div className="flex flex-col gap-6 animate-pulse">
      {/* Citation rate time-series */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="h-4 w-40 rounded bg-zinc-200 mb-4" />
        <div className="h-[200px] rounded-xl bg-zinc-50" />
      </div>
      {/* Per-LLM + top domains */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="h-4 w-36 rounded bg-zinc-200 mb-4" />
          <div className="h-[180px] rounded-xl bg-zinc-50" />
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="h-4 w-28 rounded bg-zinc-200 mb-4" />
          <div className="space-y-2">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-8 rounded-lg bg-zinc-50" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function CitationsPage({ params }: PageProps) {
  const { brandId } = await params;
  const { limits } = await requireBrandAccess(brandId);
  const allowed = limits.showCitationDetails;

  return (
    <div className="flex flex-col gap-6 p-8 max-w-5xl">
      {/* Static shell — renders instantly */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Citations
        </h1>
        <p className="text-sm text-zinc-500">
          Citation performance across all reports
        </p>
      </div>

      <PlanGateServer allowed={allowed} feature="citations" brandId={brandId}>
        <Suspense fallback={<CitationsSkeleton />}>
          <CitationsData brandId={brandId} />
        </Suspense>
      </PlanGateServer>
    </div>
  );
}
