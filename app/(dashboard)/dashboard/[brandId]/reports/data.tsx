import { getBrandReports } from "@/lib/queries";
import { requireBrandAccess } from "@/lib/auth-guard";
import Link from "next/link";

function scoreColor(_score: number): string {
  return "text-zinc-900";
}

function scoreBg(_score: number): string {
  return "bg-zinc-50 text-zinc-700 ring-zinc-200";
}

function formatAveragePosition(position: string): string {
  if (position === "early") return "Mentioned early";
  if (position === "mid") return "Mentioned mid-response";
  if (position === "late") return "Mentioned late";
  return "—";
}

function averagePositionTooltip(position: string): string | undefined {
  if (position === "early") return "Appears in first ~50 words";
  if (position === "mid") return "Appears around words 50–150";
  if (position === "late") return "Appears after ~150 words";
  return undefined;
}

function StatusPill({
  status,
  isPartial,
  failureReason,
}: {
  status: string;
  isPartial: boolean;
  failureReason: string | null;
}) {
  if (status === "running") {
    return (
      <span className="ml-2 inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-700 ring-1 ring-inset ring-blue-200">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-blue-500" />
        </span>
        Generating
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span
        className="ml-2 inline-flex items-center rounded-md bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-200"
        title={failureReason ?? undefined}
      >
        Failed
      </span>
    );
  }
  if (isPartial) {
    return (
      <span className="ml-2 inline-flex items-center rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
        Preview
      </span>
    );
  }
  return null;
}

export async function ReportsData({ brandId }: { brandId: string }) {
  const [, allReports] = await Promise.all([
    requireBrandAccess(brandId),
    getBrandReports(brandId),
  ]);
  const reports = allReports;

  if (reports.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-12 text-center">
        <p className="text-sm font-medium text-zinc-600">No reports yet</p>
        <p className="mt-1 text-sm text-zinc-400">
          Run your first GEO analysis to see results here.
        </p>
        <Link
          href={`/dashboard/${brandId}/new-report`}
          className="mt-4 inline-block rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
        >
          Run GEO Analysis
        </Link>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-100 bg-zinc-50">
            <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Date
            </th>
            <th className="px-6 py-3.5 text-center text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Score
            </th>
            <th className="px-6 py-3.5 text-center text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Mention Rate
            </th>
            <th className="px-6 py-3.5 text-center text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Citation Rate
            </th>
            <th className="px-6 py-3.5 text-center text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Avg Position
            </th>
            <th className="px-6 py-3.5 text-right text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {reports.map((report, i) => {
            const isComplete = report.status === "complete";
            const dash = <span className="text-zinc-300">—</span>;
            return (
              <tr
                key={report.id}
                className={[
                  "border-b border-zinc-100 last:border-0 transition-colors hover:bg-zinc-50/60",
                  i % 2 === 0 ? "bg-white" : "bg-zinc-50/30",
                ].join(" ")}
              >
                <td className="px-6 py-4 text-zinc-700">
                  <span className="font-medium">
                    {new Date(report.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                  <span className="ml-2 font-mono text-xs text-zinc-400">
                    {new Date(report.createdAt).toLocaleTimeString("en-US", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <StatusPill
                    status={report.status}
                    isPartial={report.isPartial}
                    failureReason={report.failureReason}
                  />
                </td>
                <td className="px-6 py-4 text-center">
                  {isComplete ? (
                    <span
                      className={[
                        "inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-bold font-mono ring-1 ring-inset",
                        scoreBg(report.overallScore),
                      ].join(" ")}
                    >
                      {Math.round(report.overallScore)}%
                    </span>
                  ) : (
                    dash
                  )}
                </td>
                <td className="px-6 py-4 text-center">
                  {isComplete ? (
                    <span
                      className={[
                        "font-mono text-sm font-semibold",
                        scoreColor(report.mentionRate),
                      ].join(" ")}
                    >
                      {Math.round(report.mentionRate)}%
                    </span>
                  ) : (
                    dash
                  )}
                </td>
                <td className="px-6 py-4 text-center">
                  {isComplete ? (
                    <span className="font-mono text-sm font-semibold text-zinc-700">
                      {Math.round(report.citationRate)}%
                    </span>
                  ) : (
                    dash
                  )}
                </td>
                <td className="px-6 py-4 text-center">
                  {isComplete ? (
                    <span className="group relative inline-flex rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
                      {formatAveragePosition(report.avgPosition)}
                      <span className="pointer-events-none absolute left-1/2 top-full z-[200] mt-2 hidden w-max max-w-[280px] -translate-x-1/2 whitespace-normal rounded-xl border border-zinc-200 bg-white px-4 py-2 text-center text-sm font-medium leading-relaxed text-zinc-700 shadow-lg group-hover:block">
                        {averagePositionTooltip(report.avgPosition)}
                      </span>
                    </span>
                  ) : (
                    dash
                  )}
                </td>
                <td className="px-6 py-4 text-right">
                  <Link
                    href={`/dashboard/${brandId}/reports/${report.id}`}
                    className="text-xs font-medium text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline"
                  >
                    {report.status === "running" ? "View progress" : "View"}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
