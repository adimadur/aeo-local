import { getCompletedBrandReports } from "@/lib/queries";
import { requireBrandAccess } from "@/lib/auth-guard";
import { InsightsCharts } from "./charts";

interface PerLLMEntry {
  provider: string;
  score: number;
  mentionCount: number;
  citationCount: number;
}

export async function InsightsData({ brandId }: { brandId: string }) {
  const [, allReports] = await Promise.all([
    requireBrandAccess(brandId),
    getCompletedBrandReports(brandId),
  ]);
  const reports = [...allReports].reverse();

  // Aggregate per-provider metrics across all reports
  const providers = ["chatgpt", "gemini", "perplexity"] as const;

  const providerStats = providers.map((provider) => {
    let totalScore = 0;
    let totalMentions = 0;
    let totalCitations = 0;
    let latestScore = 0;
    let count = 0;

    for (const report of reports) {
      const perLLM = report.perLLM as unknown as PerLLMEntry[];
      const entry = perLLM.find(
        (e) => e.provider.toLowerCase() === provider
      );
      if (entry) {
        totalScore += entry.score;
        totalMentions += entry.mentionCount;
        totalCitations += entry.citationCount;
        latestScore = entry.score;
        count++;
      }
    }

    return {
      provider,
      avgScore: count > 0 ? totalScore / count : 0,
      latestScore,
      totalMentions,
      totalCitations,
    };
  });

  const barData = providerStats.map((s) => ({
    provider: s.provider.charAt(0).toUpperCase() + s.provider.slice(1),
    avgScore: Math.round(s.avgScore),
  }));

  if (reports.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
        <p className="text-sm text-zinc-400">
          No reports yet. Run a GEO analysis to see insights.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Provider cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {providerStats.map((stat) => {
          const scoreColorClass = "text-zinc-900";

          const label =
            stat.provider === "chatgpt"
              ? "ChatGPT"
              : stat.provider === "gemini"
              ? "Gemini"
              : "Perplexity";

          return (
            <div
              key={stat.provider}
              className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
            >
              <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                {label}
              </p>
              <div className="mt-2">
                <span
                  className={`font-mono text-4xl font-bold tabular-nums ${scoreColorClass}`}
                >
                  {Math.round(stat.latestScore)}
                </span>
                <span className="ml-1 text-sm text-zinc-400">/ 100</span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">Latest score</p>
              <div className="mt-4 flex items-center gap-4 border-t border-zinc-100 pt-4">
                <div>
                  <p className="font-mono text-sm font-semibold tabular-nums text-zinc-900">
                    {stat.totalMentions}
                  </p>
                  <p className="text-xs text-zinc-400">Mentions</p>
                </div>
                <div>
                  <p className="font-mono text-sm font-semibold tabular-nums text-zinc-900">
                    {stat.totalCitations}
                  </p>
                  <p className="text-xs text-zinc-400">Citations</p>
                </div>
                <div>
                  <p className="font-mono text-sm font-semibold tabular-nums text-zinc-900">
                    {Math.round(stat.avgScore)}
                  </p>
                  <p className="text-xs text-zinc-400">Avg score</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bar chart */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-semibold text-zinc-700">
          Average Score by Provider
        </h2>
        <InsightsCharts barData={barData} />
      </div>
    </>
  );
}
