export default function Loading() {
  return (
    <div className="flex flex-col gap-6 p-8 max-w-5xl animate-pulse">
      <div>
        <div className="h-7 w-48 rounded-lg bg-zinc-200" />
        <div className="mt-2 h-4 w-64 rounded bg-zinc-100" />
      </div>
      <div className="grid grid-cols-3 gap-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="h-3 w-20 rounded bg-zinc-100 mb-3" />
            <div className="h-8 w-16 rounded bg-zinc-200 mb-2" />
            <div className="space-y-1.5">
              <div className="h-3 w-full rounded bg-zinc-50" />
              <div className="h-3 w-full rounded bg-zinc-50" />
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-zinc-200 bg-white p-5">
        <div className="h-4 w-36 rounded bg-zinc-200 mb-4" />
        <div className="h-[200px] rounded-xl bg-zinc-50" />
      </div>
    </div>
  );
}
