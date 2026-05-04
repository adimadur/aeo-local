import { notFound } from "next/navigation";
import Link from "next/link";
import { getReport } from "@/lib/queries";
import { requireBrandAccess } from "@/lib/auth-guard";
import { ReportDetailClient } from "./client";
import { ReportRunningView } from "./running-view";
import type { GEOReport, TechnicalAudit } from "@/lib/types";

interface PageProps {
  params: Promise<{ brandId: string; reportId: string }>;
}

export default async function ReportDetailPage({ params }: PageProps) {
  const { brandId, reportId } = await params;
  // Ownership check before fetching the report.
  const { brand } = await requireBrandAccess(brandId);
  const report = await getReport(reportId);

  // A report whose brandId doesn't match the URL's brandId is either
  // corrupt data or an enumeration attempt. 404 in both cases.
  if (!report || report.brandId !== brandId) return notFound();

  // Run lifecycle branches — no detail UI to show until status === "complete".
  if (report.status === "running") {
    return (
      <ReportRunningView
        reportId={report.id}
        brandId={brandId}
        startedAt={report.startedAt}
      />
    );
  }

  if (report.status === "failed") {
    return (
      <div className="mx-auto max-w-2xl p-8">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-8">
          <h1 className="text-lg font-semibold text-red-900">
            Report generation failed
          </h1>
          <p className="mt-2 text-sm text-red-700">
            {report.failureReason ?? "An unexpected error occurred."}
          </p>
          <div className="mt-6 flex gap-2">
            <Link
              href={`/dashboard/${brandId}/new-report`}
              className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
            >
              Run again
            </Link>
            <Link
              href={`/dashboard/${brandId}/reports`}
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
            >
              Back to reports
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isLocked = !brand.isUnlocked;

  // ── Hard server-side gate for locked brands ──────────────────────────
  // Top-line metrics (score, mention rate, citation rate, avg position,
  // sentiment summary) stay visible. The detailed sections — per-question
  // table, competitor list, recommendations — are dropped from the payload
  // entirely so the client can never reveal them via DOM inspection.
  let perQuestion: GEOReport["perQuestion"] = [];
  let competitors: GEOReport["competitors"] = [];
  let recommendations: GEOReport["recommendations"] = [];

  let technicalAudit: TechnicalAudit | undefined;

  if (!isLocked) {
    perQuestion = report.perQuestion as unknown as GEOReport["perQuestion"];
    competitors = report.competitors as unknown as GEOReport["competitors"];
    recommendations = report.recommendations as unknown as GEOReport["recommendations"];
    technicalAudit =
      (report.technicalAudit as unknown as TechnicalAudit | null) ?? undefined;
  }

  const geoReport: GEOReport = {
    url: brand.url,
    siteName: brand.name,
    overallScore: report.overallScore,
    mentionRate: report.mentionRate,
    citationRate: report.citationRate,
    avgMentionPosition: report.avgPosition as GEOReport["avgMentionPosition"],
    sentimentBreakdown: report.sentiment as unknown as GEOReport["sentimentBreakdown"],
    perLLM: report.perLLM as unknown as GEOReport["perLLM"],
    perQuestion,
    competitors,
    recommendations,
    technicalAudit,
  };

  return (
    <ReportDetailClient
      report={geoReport}
      reportId={report.id}
      brandId={brandId}
      createdAt={String(report.createdAt)}
      isLocked={isLocked}
      isPartial={report.isPartial}
    />
  );
}
