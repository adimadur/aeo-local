export default function DashboardLoading() {
  return (
    <div className="flex flex-col gap-6 p-8 animate-pulse">
      {/* Title skeleton */}
      <div className="flex items-center justify-between">
        <div>
          <div className="h-7 w-40 rounded-lg bg-zinc-200" />
          <div className="mt-2 h-4 w-24 rounded bg-zinc-100" />
        </div>
        <div className="h-9 w-36 rounded-xl bg-zinc-200" />
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="h-3 w-20 rounded bg-zinc-100 mb-3" />
            <div className="h-8 w-24 rounded bg-zinc-200" />
            <div className="mt-2 h-3 w-32 rounded bg-zinc-100" />
          </div>
        ))}
      </div>

      {/* Chart + table */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3 rounded-2xl border border-zinc-200 bg-white p-5">
          <div className="h-4 w-28 rounded bg-zinc-200 mb-4" />
          <div className="h-[220px] rounded-xl bg-zinc-50" />
        </div>
        <div className="lg:col-span-2 rounded-2xl border border-zinc-200 bg-white p-5">
          <div className="h-4 w-36 rounded bg-zinc-200 mb-4" />
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-10 rounded-xl bg-zinc-50" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
