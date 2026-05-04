import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCompletedBrandReports } from "@/lib/queries";
import { requireBrandAccess } from "@/lib/auth-guard";
import { MetricCard } from "@/components/dashboard/metric-card";
import { ScoreChart } from "@/components/dashboard/score-chart";
import { CompetitorTable } from "@/components/dashboard/competitor-table";
import { RecentReports } from "@/components/dashboard/recent-reports";
import { UnlockBrandButton } from "@/components/unlock-brand-button";
import { TechnicalSignalsPanel } from "@/components/technical-signals-panel";
import { TOTAL_PROMPTS } from "@/lib/generation-constants";
import type { TechnicalAudit } from "@/lib/types";

interface CompetitorJson {
  name: string;
  mentionCount: number;
  citationCount: number;
}

function formatAveragePosition(
  position: "early" | "mid" | "late" | "none" | string,
): string {
  if (position === "early") return "Mentioned early";
  if (position === "mid") return "Mentioned mid-response";
  if (position === "late") return "Mentioned late";
  return "—";
}

function averagePositionTooltip(
  position: "early" | "mid" | "late" | "none" | string,
): string | undefined {
  if (position === "early") return "Appears in first ~50 words";
  if (position === "mid") return "Appears around words 50–150";
  if (position === "late") return "Appears after ~150 words";
  return undefined;
}

export async function DashboardData({ brandId }: { brandId: string }) {
  const [{ brand, limits }, allReports, unredeemedCreditCount] = await Promise.all([
    requireBrandAccess(brandId),
    getCompletedBrandReports(brandId),
    prisma.brandReportCredit.count({
      where: { brandId, consumedAt: null },
    }),
  ]);
  const hasRunCredit = unredeemedCreditCount > 0;

  const plan = limits;

  const reports = allReports.slice(0, 20);
  const latest = reports[0] ?? null;
  const previous = reports[1] ?? null;

  function delta(curr: number, prev: number | null): number {
    if (prev === null) return 0;
    return curr - prev;
  }

  const scoreNow = latest ? latest.overallScore : 0;
  const scorePrev = previous ? previous.overallScore : null;
  const mentionNow = latest ? latest.mentionRate : 0;
  const mentionPrev = previous ? previous.mentionRate : null;
  const citationNow = latest ? latest.citationRate : 0;
  const citationPrev = previous ? previous.citationRate : null;
  const avgPosition = formatAveragePosition(latest?.avgPosition ?? "none");
  const scoreDelta = scorePrev !== null ? delta(scoreNow, scorePrev) : null;

  const chartData = [...reports].reverse().map((r) => ({
    date: new Date(r.createdAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    score: r.overallScore,
  }));

  const competitors = latest
    ? (latest.competitors as unknown as CompetitorJson[])
    : [];

  // Build ranked list: brand + competitors sorted by mentions descending
  // Server-side: limit competitors based on plan
  const brandMentions = latest ? Math.round(latest.mentionRate) : 0;
  const competitorLimit =
    plan.competitorsVisible === -1
      ? competitors.length
      : plan.competitorsVisible;
  const limitedCompetitors = competitors.slice(0, competitorLimit);

  const allEntries = [
    {
      name: brand.name,
      score: brandMentions,
      isBrand: true,
      domain: brand.domain,
    },
    ...limitedCompetitors.map((c) => ({
      name: c.name,
      score: c.mentionCount,
      isBrand: false,
      domain: `${c.name.toLowerCase().replace(/\s+/g, "")}.com`,
    })),
  ].sort((a, b) => b.score - a.score);

  const hiddenCompetitorCount = competitors.length - limitedCompetitors.length;

  const brandRank = allEntries.findIndex((e) => e.isBrand) + 1;

  // Sentiment data for metric card
  const sentiment = latest?.sentiment as {
    positive?: number;
    neutral?: number;
    negative?: number;
  } | null;
  const sentimentScore = sentiment ? Math.round(sentiment.positive ?? 0) : 0;

  // Server-side: limit recent reports by plan
  const reportsLimit =
    plan.recentReportsVisible === -1
      ? 5
      : Math.min(plan.recentReportsVisible, 5);
  const recentReports = reports.slice(0, reportsLimit).map((r) => ({
    id: r.id,
    date: new Date(r.createdAt).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }),
    score: r.overallScore,
    mentionRate: r.mentionRate,
    citationRate: r.citationRate,
  }));

  // Technical audit from the latest report (may be null on legacy rows
  // created before the audit shipped).
  const latestAudit = (latest?.technicalAudit ??
    null) as unknown as TechnicalAudit | null;

  // Surface the latest report's partial state so we can show a banner above
  // the regular dashboard content.
  const latestReportIsPartial = latest?.isPartial === true;
  const promptsRunInLatest = Array.isArray(latest?.perQuestion)
    ? (latest.perQuestion as unknown[]).length
    : 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Partial report + credit available -> resume button */}
      {latestReportIsPartial && hasRunCredit && (
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-emerald-900">
              Run credit ready - finish your report
            </p>
            <p className="mt-0.5 text-xs text-emerald-700">
              Your last report is a preview ({promptsRunInLatest}/{TOTAL_PROMPTS} prompts).
              Continuing will run the remaining {TOTAL_PROMPTS - promptsRunInLatest} and
              consume your one available run credit.
            </p>
          </div>
          <Link
            href={`/dashboard/${brandId}/new-report?resume=${latest!.id}`}
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Continue report -&gt;
          </Link>
        </div>
      )}

      {/* Partial report + no credit -> pay to continue */}
      {latestReportIsPartial && !hasRunCredit && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-amber-900">
              Preview report - {promptsRunInLatest}/{TOTAL_PROMPTS} prompts
            </p>
            <p className="mt-0.5 text-xs text-amber-700">
              Buy a $29 run credit to run the remaining {TOTAL_PROMPTS - promptsRunInLatest}{" "}
              prompts, populate every analytics tab, and unlock PDF download.
            </p>
          </div>
          <UnlockBrandButton brandId={brandId} resumeReportId={latest!.id} />
        </div>
      )}


      {/* Main content: Score chart (left) + Rank table (right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <ScoreChart
            data={chartData}
            currentScore={latest ? Math.round(scoreNow) : null}
            scoreDelta={scoreDelta}
          />
        </div>
        <div className="lg:col-span-2">
          <CompetitorTable
            brandName={brand.name}
            brandDomain={brand.domain}
            brandMentions={brandMentions}
            brandRank={brandRank}
            competitors={allEntries}
          />
        </div>
      </div>

      {/* Key Metrics row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard
          label="Mention Rate"
          value={latest ? `${Math.round(mentionNow)}%` : "-"}
          delta={
            mentionPrev !== null ? delta(mentionNow, mentionPrev) : undefined
          }
          valueTooltip="Share of prompts where your brand is mentioned."
          valueTooltipPositionClassName="-translate-x-[35%]"
          subText="Prompts where brand appears"
        />
        <MetricCard
          label="Citation Rate"
          value={latest ? `${Math.round(citationNow)}%` : "-"}
          delta={
            citationPrev !== null ? delta(citationNow, citationPrev) : undefined
          }
          valueTooltip="Share of mentions that include a source link to your brand."
          subText="Prompts with a source link"
        />
        <MetricCard
          label="Avg. Position"
          value={avgPosition}
          valueTooltip={averagePositionTooltip(latest?.avgPosition ?? "none")}
          subText="When mentioned in responses"
        />
        <MetricCard
          label="Sentiment"
          value={latest ? `${sentimentScore}%` : "-"}
          valueTooltip="Positive mention rate across all brand mentions."
          subText="Positive sentiment rate"
        />
      </div>

      {/* Technical AI-SEO signals - only shows when the latest report carries
          a TechnicalAudit payload (i.e. ran after Wave C shipped). */}
      {latestAudit && <TechnicalSignalsPanel audit={latestAudit} />}

      {/* Share of Voice - competitor bar chart */}
      {allEntries.length > 1 && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="mb-1">
            <p className="text-sm font-semibold text-zinc-900">
              Share of Voice
            </p>
            <p className="text-xs text-zinc-400">
              Mentions of {brand.name} in AI-generated answers in relation to
              competitors
            </p>
          </div>
          <div className="mt-4 space-y-3">
            {allEntries.slice(0, 8).map((entry) => {
              const maxScore = allEntries[0]?.score || 1;
              const pct = Math.round((entry.score / maxScore) * 100);
              return (
                <div key={entry.name} className="flex items-center gap-3">
                  <div className="flex w-32 shrink-0 items-center gap-2">
                    {entry.isBrand ? (
                      <img
                        src={`https://www.google.com/s2/favicons?domain=${entry.domain}&sz=32`}
                        alt=""
                        width={14}
                        height={14}
                        className="rounded-sm"
                      />
                    ) : (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-zinc-200 text-[8px] font-bold text-zinc-500">
                        {entry.name.charAt(0)}
                      </span>
                    )}
                    <span
                      className={`truncate text-xs ${entry.isBrand ? "font-semibold text-zinc-900" : "text-zinc-600"}`}
                    >
                      {entry.name}
                    </span>
                  </div>
                  <div className="flex-1">
                    <div className="h-5 rounded-full bg-zinc-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${entry.isBrand ? "bg-zinc-900" : "bg-zinc-300"}`}
                        style={{ width: `${Math.max(pct, 4)}%` }}
                      />
                    </div>
                  </div>
                  <span className="w-12 shrink-0 text-right font-mono text-xs font-medium text-zinc-500">
                    {entry.score}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Hidden competitors gate */}
          {hiddenCompetitorCount > 0 && (
            <div className="mt-4 pt-4 border-t border-zinc-100 flex flex-col items-center gap-2 text-center">
              <p className="text-xs text-zinc-400">
                +{hiddenCompetitorCount} more competitor
                {hiddenCompetitorCount !== 1 ? "s" : ""} hidden
              </p>
              <UnlockBrandButton
                brandId={brandId}
                resumeReportId={latestReportIsPartial ? latest!.id : undefined}
                className="rounded-lg bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98]"
              />
            </div>
          )}
        </div>
      )}

      {/* Recent Reports */}
      <RecentReports brandId={brandId} reports={recentReports} />
    </div>
  );
}




