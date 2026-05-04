import { Suspense } from "react";
import { ReportsData } from "./data";
import { requireBrandAccess } from "@/lib/auth-guard";

interface PageProps {
  params: Promise<{ brandId: string }>;
}

function ReportsSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border border-zinc-200 bg-white overflow-hidden">
      <div className="border-b border-zinc-100 bg-zinc-50 px-6 py-3.5 flex gap-6">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-3 rounded bg-zinc-200" style={{ width: `${[80, 60, 80, 80, 80, 50][i]}px` }} />
        ))}
      </div>
      <div className="divide-y divide-zinc-100">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="px-6 py-4 flex items-center gap-6">
            <div className="h-4 w-36 rounded bg-zinc-100" />
            <div className="h-6 w-14 rounded-lg bg-zinc-100" />
            <div className="h-4 w-12 rounded bg-zinc-100" />
            <div className="h-4 w-12 rounded bg-zinc-100" />
            <div className="h-5 w-10 rounded bg-zinc-100" />
            <div className="h-3 w-8 rounded bg-zinc-100 ml-auto" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default async function ReportHistoryPage({ params }: PageProps) {
  const { brandId } = await params;
  await requireBrandAccess(brandId);

  return (
    <div className="flex flex-col gap-6 p-8">
      {/* Static shell — renders instantly */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Report History
        </h1>
        <p className="text-sm text-zinc-500">All GEO analysis runs</p>
      </div>

      {/* Async data — streams in via Suspense */}
      <Suspense fallback={<ReportsSkeleton />}>
        <ReportsData brandId={brandId} />
      </Suspense>
    </div>
  );
}
