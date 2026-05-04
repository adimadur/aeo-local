"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { useBrandLimits } from "@/components/brand-limits-context";
import { UnlockBrandButton } from "@/components/unlock-brand-button";

interface ReportRow {
  id: string;
  date: string;
  score: number;
  mentionRate: number;
  citationRate: number;
}

interface RecentReportsProps {
  brandId: string;
  reports: ReportRow[];
}

function scoreColor(score: number): string {
  if (score >= 70) return "text-emerald-600";
  if (score >= 40) return "text-amber-600";
  return "text-rose-600";
}

function scoreBg(score: number): string {
  if (score >= 70) return "bg-emerald-50";
  if (score >= 40) return "bg-amber-50";
  return "bg-rose-50";
}

export function RecentReports({ brandId, reports }: RecentReportsProps) {
  const { limits } = useBrandLimits();

  // -1 means unlimited (unlocked brand)
  const visibleLimit =
    limits.recentReportsVisible === -1
      ? reports.length
      : limits.recentReportsVisible;
  const visibleReports = reports.slice(0, visibleLimit);
  const hasMore = reports.length > visibleLimit;

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <div className="flex items-center justify-between px-5 py-4">
        <p className="text-sm font-semibold text-zinc-900">Recent Reports</p>
        <Link
          href={`/dashboard/${brandId}/reports`}
          className="text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-700"
        >
          View all →
        </Link>
      </div>

      {reports.length === 0 ? (
        <div className="px-5 pb-8 pt-4 text-center">
          <p className="text-sm text-zinc-400">
            No reports yet. Run your first report to see insights.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-t border-zinc-100">
                <th className="px-5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Date
                </th>
                <th className="px-5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Score
                </th>
                <th className="px-5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Mentions
                </th>
                <th className="px-5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Citations
                </th>
                <th className="px-5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleReports.map((report) => (
                <tr
                  key={report.id}
                  className="border-t border-zinc-100 transition-colors hover:bg-zinc-50/60"
                >
                  <td className="px-5 py-3 font-mono text-xs text-zinc-600">
                    {report.date}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={cn(
                        "font-mono text-sm font-bold",
                        scoreColor(report.score)
                      )}
                    >
                      {Math.round(report.score)}%
                    </span>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-zinc-600">
                    {report.mentionRate.toFixed(0)}%
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-zinc-600">
                    {report.citationRate.toFixed(0)}%
                  </td>
                  <td className="px-5 py-3">
                    <Link
                      href={`/dashboard/${brandId}/reports/${report.id}`}
                      className="text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-800"
                    >
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {hasMore && (
            <div className="flex flex-col items-center gap-2 border-t border-zinc-100 px-5 py-3 text-center">
              <p className="text-xs text-zinc-400">
                {reports.length - visibleLimit} more report{reports.length - visibleLimit !== 1 ? "s" : ""} hidden.
              </p>
              <UnlockBrandButton
                brandId={brandId}
                className="rounded-lg bg-zinc-900 px-4 py-1.5 text-[11px] font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98]"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
