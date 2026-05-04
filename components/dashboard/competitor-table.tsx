"use client";

import { useBrandLimits } from "@/components/brand-limits-context";
import { UnlockBrandButton } from "@/components/unlock-brand-button";

interface RankedEntry {
  name: string;
  score: number;
  isBrand: boolean;
  domain: string;
}

interface CompetitorTableProps {
  brandName: string;
  brandDomain: string;
  brandMentions: number;
  brandRank: number;
  competitors: RankedEntry[];
}

export function CompetitorTable({
  competitors,
}: CompetitorTableProps) {
  const { limits, brandId } = useBrandLimits();
  const hasCompetitors = competitors.filter((e) => !e.isBrand).length > 0;

  const brand = competitors.find((e) => e.isBrand);
  const allCompetitors = competitors.filter((e) => !e.isBrand);

  // -1 means unlimited (unlocked brand)
  const visibleLimit =
    limits.competitorsVisible === -1
      ? allCompetitors.length
      : limits.competitorsVisible;
  const visibleCompetitors = allCompetitors.slice(0, visibleLimit);
  const hiddenCompetitors = allCompetitors.slice(visibleLimit);
  const hasHidden = hiddenCompetitors.length > 0;

  // Cap the table at 4 rows total — keeps the panel compact next to the score chart.
  const displayList = (brand
    ? [brand, ...visibleCompetitors]
    : visibleCompetitors
  ).slice(0, 4);

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm h-full flex flex-col">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400 mb-4">
        Top Competitors
      </p>

      {/* Table */}
      <div className="flex-1 -mx-2">
        {/* Header */}
        <div className="flex items-center px-4 pb-2 border-b border-zinc-100">
          <span className="flex-1 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
            Brand
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
            Mention Rate
          </span>
        </div>

        {/* Rows */}
        <div className="mt-1">
          {displayList.map((entry, index) => (
            <div
              key={entry.name}
              className={`flex items-center gap-2.5 rounded-lg px-4 py-2.5 transition-all duration-150 ${
                entry.isBrand ? "bg-zinc-900 my-0.5" : "hover:bg-zinc-50"
              }`}
            >
              <span
                className={`font-mono text-[11px] w-4 shrink-0 ${
                  entry.isBrand ? "text-zinc-500" : "text-zinc-400"
                }`}
              >
                {index + 1}
              </span>

              {entry.isBrand ? (
                <img
                  src={`https://www.google.com/s2/favicons?domain=${entry.domain}&sz=32`}
                  alt=""
                  width={14}
                  height={14}
                  className="shrink-0 rounded-sm"
                />
              ) : (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-zinc-200 text-[8px] font-bold text-zinc-500">
                  {entry.name.charAt(0)}
                </span>
              )}

              <span
                className={`flex-1 truncate text-[13px] ${
                  entry.isBrand
                    ? "font-semibold text-white"
                    : "text-zinc-700"
                }`}
              >
                {entry.name}
                {entry.isBrand && (
                  <span className="ml-1.5 rounded bg-zinc-700 px-1.5 py-px text-[9px] font-medium text-zinc-400 align-middle">
                    You
                  </span>
                )}
              </span>

              <span
                className={`font-mono text-[12px] font-medium tabular-nums ${
                  entry.isBrand ? "text-zinc-400" : "text-zinc-500"
                }`}
              >
                {entry.score}%
              </span>
            </div>
          ))}
        </div>

        {/* Hidden competitors — clean locked rows */}
        {hasHidden && (
          <div className="mt-1">
            {/* Placeholder rows */}
            {hiddenCompetitors.slice(0, 3).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2.5 rounded-lg px-4 py-2.5"
              >
                <span className="font-mono text-[11px] w-4 shrink-0 text-zinc-300">
                  {visibleCompetitors.length + idx + 2}
                </span>
                <span className="flex h-4 w-4 shrink-0 rounded bg-zinc-100" />
                <div className="flex-1 flex flex-col gap-1">
                  <div className="h-3 w-24 rounded bg-zinc-100" />
                </div>
                <div className="h-3 w-8 rounded bg-zinc-100" />
              </div>
            ))}
            {/* Unlock CTA */}
            <div className="flex flex-col items-center gap-2 py-4 mt-1 border-t border-zinc-100">
              <p className="text-xs font-medium text-zinc-500">
                +{hiddenCompetitors.length} more competitor{hiddenCompetitors.length !== 1 ? "s" : ""}
              </p>
              {brandId && (
                <UnlockBrandButton
                  brandId={brandId}
                  className="rounded-lg bg-zinc-900 px-4 py-1.5 text-[11px] font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98]"
                />
              )}
            </div>
          </div>
        )}

        {/* Empty state */}
        {!hasCompetitors && (
          <p className="text-center text-xs text-zinc-400 py-6">
            Run a new report to see competitor rankings
          </p>
        )}
      </div>
    </div>
  );
}
