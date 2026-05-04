import { Suspense } from "react";
import { PromptsData } from "./data";
import { requireBrandAccess } from "@/lib/auth-guard";

interface PageProps {
  params: Promise<{ brandId: string }>;
}

function PromptsSkeleton() {
  return (
    <div className="animate-pulse">
      {/* Table skeleton */}
      <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
        <div className="border-b border-zinc-100 bg-zinc-50 px-6 py-3.5 flex gap-6">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-3 rounded bg-zinc-200" style={{ width: `${[120, 60, 80, 60, 80][i]}px` }} />
          ))}
        </div>
        <div className="divide-y divide-zinc-100">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="px-6 py-4 flex gap-6 items-center">
              <div className="h-4 w-64 rounded bg-zinc-100" />
              <div className="h-3 w-16 rounded bg-zinc-100" />
              <div className="h-3 w-20 rounded bg-zinc-200" />
              <div className="h-3 w-14 rounded bg-zinc-100" />
              <div className="h-3 w-16 rounded bg-zinc-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default async function PromptsPage({ params }: PageProps) {
  const { brandId } = await params;
  await requireBrandAccess(brandId);

  return (
    <div className="flex flex-col gap-6 p-8 max-w-5xl">
      {/* Static shell — renders instantly */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Prompt Volumes
        </h1>
        <p className="text-sm text-zinc-500">
          Prompt mention rates across all reports
        </p>
      </div>

      {/* Async data — streams in via Suspense */}
      <Suspense fallback={<PromptsSkeleton />}>
        <PromptsData brandId={brandId} />
      </Suspense>
    </div>
  );
}
