import { Suspense } from "react";
import { SentimentData } from "./data";
import { PlanGateServer } from "@/components/plan-gate-server";
import { requireBrandAccess } from "@/lib/auth-guard";

interface PageProps {
  params: Promise<{ brandId: string }>;
}

function SentimentSkeleton() {
  return (
    <div className="flex flex-col gap-6 animate-pulse">
      {/* Time-series chart */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="h-4 w-40 rounded bg-zinc-200 mb-4" />
        <div className="h-[220px] rounded-xl bg-zinc-50" />
      </div>
      {/* Per-LLM breakdown */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="h-4 w-48 rounded bg-zinc-200 mb-4" />
        <div className="h-[200px] rounded-xl bg-zinc-50" />
      </div>
    </div>
  );
}

export default async function SentimentPage({ params }: PageProps) {
  const { brandId } = await params;
  const { limits } = await requireBrandAccess(brandId);
  const allowed = limits.showSentimentBreakdown;

  return (
    <div className="flex flex-col gap-6 p-8 max-w-5xl">
      {/* Static shell — renders instantly */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Sentiment
        </h1>
        <p className="text-sm text-zinc-500">
          Sentiment trends over time
        </p>
      </div>

      <PlanGateServer allowed={allowed} feature="sentiment" brandId={brandId}>
        <Suspense fallback={<SentimentSkeleton />}>
          <SentimentData brandId={brandId} />
        </Suspense>
      </PlanGateServer>
    </div>
  );
}
