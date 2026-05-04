"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import ReactMarkdown from "react-markdown";
import type { GEOReport, QuestionResult, ProviderResult } from "@/lib/types";
import { useBrandLimits } from "@/components/brand-limits-context";
import { UnlockBrandButton } from "@/components/unlock-brand-button";
import { TechnicalSignalsPanel } from "@/components/technical-signals-panel";

const PDFReport = dynamic(() => import("@/components/pdf-report"), {
  ssr: false,
});

interface Props {
  report: GEOReport;
  reportId: string;
  brandId: string;
  createdAt: string;
  isLocked: boolean;
  isPartial: boolean;
}

const PROVIDER_LABELS: Record<string, string> = {
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  perplexity: "Perplexity",
};

function formatAveragePosition(
  position: "early" | "mid" | "late" | "none",
): string {
  if (position === "early") return "Mentioned early";
  if (position === "mid") return "Mentioned mid-response";
  if (position === "late") return "Mentioned late";
  return "—";
}

function averagePositionTooltip(
  position: "early" | "mid" | "late" | "none",
): string | undefined {
  if (position === "early") return "Appears in first ~50 words";
  if (position === "mid") return "Appears around words 50–150";
  if (position === "late") return "Appears after ~150 words";
  return undefined;
}

// Score helpers

function scoreColor(_score: number) {
  return "text-zinc-900";
}

function scoreBg(_score: number) {
  return "bg-zinc-50 text-zinc-700 border-zinc-200";
}

function scoreLabel(score: number) {
  if (score >= 60) return "Strong visibility";
  if (score >= 30) return "Moderate visibility";
  return "Low visibility";
}

// PDF Export

function ExportPDFButton({ report }: { report: GEOReport }) {
  const pdfRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    if (exporting) return;
    if (!pdfRef.current) return;
    setExporting(true);
    try {
      // html2canvas-pro supports modern CSS color functions (oklch, lab,
      // color-mix) that Tailwind v4 emits - original html2canvas chokes.
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import("html2canvas-pro"),
        import("jspdf"),
      ]);

      const PAGE_W = 794;  // A4 @ 96dpi (px)
      const PAGE_H = 1123;

      // Collect safe cut-lines (tops of each [data-pdf-section]) BEFORE
      // rasterizing, measured relative to pdfRef in on-screen px.
      const containerTop = pdfRef.current.getBoundingClientRect().top;
      const sectionTopsCssPx = Array.from(
        pdfRef.current.querySelectorAll<HTMLElement>("[data-pdf-section]"),
      )
        .map((el) => el.getBoundingClientRect().top - containerTop)
        .filter((y) => y > 0)
        .sort((a, b) => a - b);

      // Render the WHOLE template as one tall canvas, then slice it into
      // PAGE_H-tall pages. This avoids the "every section is its own page"
      // problem and lets long content flow naturally across pages.
      const canvas = await html2canvas(pdfRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
      });

      const pdf = new jsPDF({
        unit: "px",
        format: [PAGE_W, PAGE_H],
        orientation: "portrait",
        hotfixes: ["px_scaling"],
      });

      // Convert canvas pixels into PDF units. The canvas is rendered at
      // scale=2, so its pixel height is ~2x the on-screen px. We map
      // canvas.width -> PAGE_W and slice the canvas into PAGE_H-tall strips.
      const cssToCanvas = canvas.width / pdfRef.current.offsetWidth;
      const maxSliceHeightPx = Math.floor((PAGE_H * canvas.width) / PAGE_W);
      const sectionTopsCanvasPx = sectionTopsCssPx.map((y) =>
        Math.max(0, Math.floor(y * cssToCanvas) - 1),
      );

      const sliceCanvas = document.createElement("canvas");
      sliceCanvas.width = canvas.width;
      const ctx = sliceCanvas.getContext("2d")!;

      let cursorY = 0;
      let pageIdx = 0;
      while (cursorY < canvas.height) {
        const idealEnd = cursorY + maxSliceHeightPx;

        // Find the last section-top that's > cursorY and <= idealEnd - that's
        // where we cut. Falls back to idealEnd if a single section is taller
        // than a page (unavoidable hard cut through content).
        let cutY = idealEnd;
        for (let k = sectionTopsCanvasPx.length - 1; k >= 0; k--) {
          const y = sectionTopsCanvasPx[k];
          if (y > cursorY && y <= idealEnd) {
            cutY = y;
            break;
          }
        }
        // Last page: take everything that remains.
        if (idealEnd >= canvas.height) cutY = canvas.height;

        const remaining = cutY - cursorY;
        sliceCanvas.height = remaining;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, sliceCanvas.width, remaining);
        ctx.drawImage(
          canvas,
          0, cursorY, canvas.width, remaining,
          0, 0, canvas.width, remaining,
        );

        const imgData = sliceCanvas.toDataURL("image/jpeg", 0.95);
        const renderH = (remaining * PAGE_W) / canvas.width;
        if (pageIdx > 0) pdf.addPage([PAGE_W, PAGE_H], "portrait");
        pdf.addImage(imgData, "JPEG", 0, 0, PAGE_W, renderH);

        cursorY = cutY;
        pageIdx += 1;
      }

      pdf.save(
        `geo-report-${report.siteName.toLowerCase().replace(/\s+/g, "-")}.pdf`,
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <button
        onClick={handleExport}
        disabled={exporting}
        className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50"
      >
        {exporting ? "Exporting..." : "Export PDF"}
      </button>
      {/* Off-screen PDF template */}
      <PDFReport ref={pdfRef} report={report} />
    </>
  );
}

// Mention badge

function MentionBadge({
  result,
}: {
  result: ProviderResult | undefined;
}) {
  if (!result || result.mentionType === "none") {
    return (
      <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-400">
        -
      </span>
    );
  }
  const isDirect = result.mentionType === "direct";
  return (
    <span
      className={[
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        isDirect
          ? "bg-emerald-50 text-emerald-700"
          : "bg-amber-50 text-amber-700",
      ].join(" ")}
    >
      {isDirect ? "Direct" : "Contextual"}
    </span>
  );
}

function SentimentBadge({ sentiment }: { sentiment: ProviderResult["sentiment"] }) {
  const map = {
    positive: "bg-zinc-100 text-zinc-700",
    neutral: "bg-zinc-100 text-zinc-500",
    negative: "bg-zinc-100 text-zinc-600",
    none: "bg-zinc-100 text-zinc-400",
  };
  return (
    <span
      className={[
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize",
        map[sentiment],
      ].join(" ")}
    >
      {sentiment === "none" ? "-" : sentiment}
    </span>
  );
}

function PositionBadge({ position }: { position: ProviderResult["mentionPosition"] }) {
  if (position === "none") {
    return (
      <span className="font-mono text-xs text-zinc-400">-</span>
    );
  }
  return (
    <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs capitalize text-zinc-600">
      {position}
    </span>
  );
}

// Expandable question row

function QuestionRow({
  q,
  index,
}: {
  q: QuestionResult;
  index: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr
        className={[
          "cursor-pointer border-b border-zinc-100 transition-colors hover:bg-zinc-50/60",
          open ? "bg-zinc-50/60" : index % 2 === 0 ? "bg-white" : "bg-zinc-50/30",
        ].join(" ")}
        onClick={() => setOpen((v) => !v)}
      >
        <td className="px-5 py-3.5">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0 text-zinc-300 transition-transform duration-200" style={{ transform: open ? "rotate(90deg)" : "rotate(0deg)" }}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="text-sm text-zinc-700 leading-snug">{q.question}</span>
          </div>
          <span className="ml-6 mt-1 inline-block rounded bg-zinc-100 px-1.5 py-0.5 text-xs capitalize text-zinc-400">
            {q.category}
          </span>
        </td>
        {["chatgpt", "gemini", "perplexity"].map((provider) => {
          const r = q.results.find((x) => x.provider === provider);
          return (
            <td key={provider} className="px-4 py-3.5 text-center">
              <MentionBadge result={r} />
            </td>
          );
        })}
      </tr>

      {open && (
        <tr className="border-b border-zinc-100 bg-zinc-50/40">
          <td colSpan={4} className="px-5 py-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {["chatgpt", "gemini", "perplexity"].map((provider) => {
                const r = q.results.find((x) => x.provider === provider);
                return (
                  <ProviderDetail key={provider} provider={provider} result={r} />
                );
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function ProviderDetail({
  provider,
  result,
}: {
  provider: string;
  result: ProviderResult | undefined;
}) {
  const [showFull, setShowFull] = useState(false);

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-zinc-400">
        {PROVIDER_LABELS[provider] ?? provider}
      </p>

      {!result || result.mentionType === "none" ? (
        <p className="text-xs text-zinc-400">Not mentioned</p>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Badges */}
          <div className="flex flex-wrap gap-1.5">
            <MentionBadge result={result} />
            <SentimentBadge sentiment={result.sentiment} />
            <PositionBadge position={result.mentionPosition} />
          </div>

          {/* Keywords */}
          {result.keywords.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-zinc-400">Keywords found</p>
              <div className="flex flex-wrap gap-1">
                {result.keywords.map((kw) => (
                  <span
                    key={kw.keyword}
                    className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-600"
                  >
                    {kw.keyword}
                    <span className="ml-1 text-zinc-400">x{kw.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Citations */}
          {result.citations.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-zinc-400">Citations</p>
              <div className="flex flex-col gap-1">
                {result.citations.map((c) => (
                  <div key={c.url} className="flex items-center gap-1.5">
                    <span className="font-mono text-xs text-zinc-400">
                      {c.position}.
                    </span>
                    <span
                      className={[
                        "truncate text-xs",
                        c.isTarget
                          ? "font-semibold text-emerald-700"
                          : "text-zinc-500",
                      ].join(" ")}
                      title={c.url}
                    >
                      {c.isTarget ? "* " : ""}
                      {c.domain}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Response text */}
          {result.answer && (
            <div>
              <p className="mb-1 text-xs font-medium text-zinc-400">Response</p>
              <div className={`text-xs leading-relaxed text-zinc-500 ${!showFull ? "max-h-24 overflow-hidden" : ""}`}>
                <div className="prose prose-xs prose-zinc max-w-none [&_h1]:text-sm [&_h2]:text-xs [&_h3]:text-xs [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_h1]:mt-2 [&_h2]:mt-2 [&_h3]:mt-1 [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0.5 [&_strong]:text-zinc-800">
                  <ReactMarkdown>{result.answer}</ReactMarkdown>
                </div>
              </div>
              {result.answer.length > 200 && (
                <button
                  className="mt-1 text-xs text-zinc-400 underline hover:text-zinc-700"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowFull((v) => !v);
                  }}
                >
                  {showFull ? "Show less" : "Show full response"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Main client component

export function ReportDetailClient({
  report,
  reportId,
  brandId,
  createdAt,
  isLocked,
  isPartial,
}: Props) {
  const { limits } = useBrandLimits();
  const date = new Date(createdAt).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const totalQuestions = report.perQuestion.length;

  return (
    <div className="flex flex-col gap-6 p-8">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-xs text-zinc-400">
        <Link href={`/dashboard/${brandId}`} className="hover:text-zinc-700">
          Dashboard
        </Link>
        <span>/</span>
        <Link href={`/dashboard/${brandId}/reports`} className="hover:text-zinc-700">
          Reports
        </Link>
        <span>/</span>
        <span className="text-zinc-600">{date}</span>
      </nav>

      {/* Title row */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
              {report.siteName}
            </h1>
            {isPartial && (
              <span className="inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                Preview
              </span>
            )}
          </div>
          <p className="font-mono text-xs text-zinc-400">{report.url}</p>
        </div>
        {limits.canExportPDF ? (
          <ExportPDFButton report={report} />
        ) : (
          <div className="flex items-center gap-2">
            <button
              disabled
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-400 cursor-not-allowed flex items-center gap-2"
              title="Unlock this brand to download the PDF"
            >
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              Export PDF
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">LOCKED</span>
            </button>
            <UnlockBrandButton brandId={brandId} resumeReportId={isPartial ? reportId : undefined} />
          </div>
        )}
      </div>

      {/* Score card - monochromatic */}
      <div className="flex items-center gap-6 rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="flex flex-col items-center gap-1">
          <span
            className={[
              "font-mono text-6xl font-black leading-none tracking-tighter",
              scoreColor(report.overallScore),
            ].join(" ")}
          >
            {Math.round(report.overallScore)}
            <span className="text-3xl">%</span>
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
            {scoreLabel(report.overallScore)}
          </span>
        </div>
        <div className="h-12 w-px bg-zinc-200" />
        <p className="text-sm text-zinc-500">GEO Visibility Score - {date}</p>
      </div>

      {/* Key metrics row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <MetricCard
          label="Mention Rate"
          value={`${Math.round(report.mentionRate)}%`}
          valueTooltip="Share of prompts where your brand is mentioned."
          valueTooltipPositionClassName="-translate-x-[35%]"
          sub="of prompts"
        />
        <MetricCard
          label="Citation Rate"
          value={`${Math.round(report.citationRate)}%`}
          valueTooltip="Share of mentions that include a source link to your brand."
          sub="of mentions"
        />
        <MetricCard
          label="Avg Position"
          value={formatAveragePosition(report.avgMentionPosition)}
          valueTooltip={averagePositionTooltip(report.avgMentionPosition)}
          sub="in responses"
          mono={false}
        />
        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <div className="group relative inline-flex">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Sentiment
            </p>
            <span className="pointer-events-none absolute left-1/2 top-full z-[200] mt-2 hidden w-max max-w-[280px] -translate-x-1/2 whitespace-normal rounded-xl border border-zinc-200 bg-white px-4 py-2 text-center text-sm font-medium leading-relaxed text-zinc-700 shadow-lg group-hover:block">
              Count of positive, neutral, and negative mentions across responses.
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2 group relative">
            <span className="font-mono text-xl font-bold text-zinc-800">
              {report.sentimentBreakdown.positive}
            </span>
            <span className="text-zinc-300">/</span>
            <span className="font-mono text-lg font-semibold text-zinc-500">
              {report.sentimentBreakdown.neutral}
            </span>
            <span className="text-zinc-300">/</span>
            <span className="font-mono text-lg font-semibold text-zinc-400">
              {report.sentimentBreakdown.negative}
            </span>
            <span className="pointer-events-none absolute left-1/2 top-full z-[200] mt-2 hidden w-max max-w-[280px] -translate-x-1/2 whitespace-normal rounded-xl border border-zinc-200 bg-white px-4 py-2 text-center text-sm font-medium leading-relaxed text-zinc-700 shadow-lg group-hover:block">
              Positive / Neutral / Negative mention counts.
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">pos / neu / neg</p>
        </div>
      </div>

      {/* Per-LLM breakdown */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {report.perLLM.map((llm) => (
          <div
            key={llm.provider}
            className="rounded-2xl border border-zinc-200 bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-zinc-800">
                {PROVIDER_LABELS[llm.provider] ?? llm.provider}
              </p>
              <span
                className={[
                  "font-mono text-2xl font-black leading-none tracking-tighter",
                  scoreColor(llm.score),
                ].join(" ")}
              >
                {llm.score}%
              </span>
            </div>
            <div className="mt-4 flex flex-col gap-1.5 border-t border-zinc-100 pt-3 text-xs text-zinc-500">
              <div className="flex justify-between">
                <span>Mentions</span>
                <span className="font-mono font-semibold text-zinc-800">
                  {llm.mentionCount}
                  <span className="font-normal text-zinc-400">/{totalQuestions}</span>
                </span>
              </div>
              <div className="flex justify-between">
                <span>Citations</span>
                <span className="font-mono font-semibold text-zinc-800">{llm.citationCount}</span>
              </div>
              <div className="flex justify-between">
                <span>Avg position</span>
                <span className="group relative inline-flex font-medium text-zinc-700">
                  {formatAveragePosition(llm.avgPosition)}
                  <span className="pointer-events-none absolute left-1/2 top-full z-[200] mt-2 hidden w-max max-w-[280px] -translate-x-1/2 whitespace-normal rounded-xl border border-zinc-200 bg-white px-4 py-2 text-center text-sm font-medium leading-relaxed text-zinc-700 shadow-lg group-hover:block">
                    {averagePositionTooltip(llm.avgPosition)}
                  </span>
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Locked-brand paywall replaces all detail sections */}
      {isLocked && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100">
            <svg
              className="h-6 w-6 text-amber-700"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>
          <h2 className="mt-4 text-lg font-semibold text-zinc-900">
            {isPartial
              ? "This is a free preview unlock the full report"
              : "Full report is locked for this brand"}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600">
            {isPartial ? (
              <>
                You ran <span className="font-semibold text-zinc-800">5 of 25</span> prompts (the
                first category). Unlock to run the remaining 20 prompts and reveal
                Insights, Sentiment, Citations, competitor breakdown, and PDF download.
              </>
            ) : (
              <>
                The summary metrics above are visible to everyone. Per-prompt
                answers, citations, competitor breakdowns, and recommendations
                require a one-time unlock.
              </>
            )}
          </p>
          <div className="mt-5 flex justify-center">
            <UnlockBrandButton brandId={brandId} resumeReportId={isPartial ? reportId : undefined} />
          </div>
        </div>
      )}

      {/* Prompts table */}
      {!isLocked && (
      <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
        <div className="border-b border-zinc-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-zinc-800">
            Prompt-by-Prompt Analysis
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-100 bg-zinc-50">
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Prompt
                </th>
                {["ChatGPT", "Gemini", "Perplexity"].map((p) => (
                  <th
                    key={p}
                    className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-zinc-400"
                  >
                    {p}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.perQuestion.map((q, i) => {
                const isHidden = limits.hiddenQuestionResults > 0 && i >= report.perQuestion.length - limits.hiddenQuestionResults;
                if (isHidden) {
                  return (
                    <tr key={i} className="border-b border-zinc-100">
                      <td colSpan={4} className="relative px-5 py-4">
                        <div className="blur-sm select-none pointer-events-none">
                          <span className="text-sm text-zinc-700">{q.question}</span>
                        </div>
                        <div className="absolute inset-0 flex items-center justify-center">
                          <UnlockBrandButton
                            brandId={brandId}
                            resumeReportId={isPartial ? reportId : undefined}
                            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                }
                return <QuestionRow key={i} q={q} index={i} />;
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Competitors */}
      {!isLocked && report.competitors.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
          <div className="border-b border-zinc-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-zinc-800">
              Competitor Visibility
            </h2>
          </div>
          {(() => {
            const compLimit = limits.competitorsVisible === -1 ? report.competitors.length : limits.competitorsVisible;
            const visibleComps = report.competitors.slice(0, compLimit);
            const hiddenComps = report.competitors.slice(compLimit);
            return (
              <>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-100 bg-zinc-50">
                      <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-zinc-400">
                        Brand
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-zinc-400">
                        Mentions
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-zinc-400">
                        Citations
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleComps.map((c, i) => (
                      <tr
                        key={c.name}
                        className={[
                          "border-b border-zinc-100 last:border-0",
                          i % 2 === 0 ? "bg-white" : "bg-zinc-50/30",
                        ].join(" ")}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-100 font-mono text-xs font-bold text-zinc-400">
                              {i + 1}
                            </span>
                            <span className="font-medium text-zinc-700">{c.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-center font-mono font-bold text-zinc-700">
                          {c.mentionCount}
                        </td>
                        <td className="px-4 py-3.5 text-center font-mono text-zinc-500">
                          {c.citationCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {hiddenComps.length > 0 && (
                  <div className="flex flex-col items-center gap-2 border-t border-zinc-100 px-5 py-3 text-center">
                    <p className="text-xs text-zinc-400">
                      {hiddenComps.length} more competitor{hiddenComps.length !== 1 ? "s" : ""} hidden.
                    </p>
                    <UnlockBrandButton brandId={brandId} resumeReportId={isPartial ? reportId : undefined} />
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* Technical signals panel - raw AI-SEO audit. Paywalled behind the
          same unlock as other detail sections. */}
      {!isLocked && report.technicalAudit && (
        <TechnicalSignalsPanel audit={report.technicalAudit} />
      )}

      {/* Recommendations */}
      {!isLocked && report.recommendations.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="mb-4 text-sm font-semibold text-zinc-800">
            Recommendations
          </h2>
          {(() => {
            const recLimit = limits.showRecommendations === -1 ? report.recommendations.length : limits.showRecommendations;
            const visibleRecs = report.recommendations.slice(0, recLimit);
            const hiddenRecCount = report.recommendations.length - visibleRecs.length;
            return (
              <>
                <div className="flex flex-col gap-0">
                  {visibleRecs.map((rec, i) => {
                    const sev = typeof rec === "object" ? rec.severity : null;
                    const sevStyle =
                      sev === "P0"
                        ? "bg-red-600 text-white"
                        : sev === "P1"
                          ? "bg-amber-500 text-white"
                          : sev === "P2"
                            ? "bg-zinc-400 text-white"
                            : "bg-zinc-900 text-white";
                    const title = typeof rec === "object" ? rec.title : null;
                    const evidence = typeof rec === "object" ? rec.evidence : null;
                    const action =
                      typeof rec === "object" ? rec.action : (rec as string);
                    const category =
                      typeof rec === "object" ? rec.category : null;
                    return (
                      <div
                        key={typeof rec === "object" ? rec.id : i}
                        className={[
                          "flex gap-4 py-4",
                          i < visibleRecs.length - 1 || hiddenRecCount > 0
                            ? "border-b border-zinc-100"
                            : "",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "flex h-7 shrink-0 items-center justify-center rounded-lg px-2 font-mono text-xs font-bold",
                            sevStyle,
                          ].join(" ")}
                        >
                          {sev ?? i + 1}
                        </span>
                        <div className="flex-1 pt-0.5">
                          {title && (
                            <p className="mb-1 text-sm font-semibold text-zinc-900">
                              {title}
                              {category && (
                                <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
                                  {category}
                                </span>
                              )}
                            </p>
                          )}
                          <p className="text-sm leading-relaxed text-zinc-600">
                            {action}
                          </p>
                          {evidence && (
                            <p className="mt-1 text-xs text-zinc-400">
                              Evidence: {evidence}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {hiddenRecCount > 0 && (
                  <div className="flex flex-col items-center gap-2 pt-3 text-center">
                    <p className="text-xs text-zinc-400">
                      {hiddenRecCount} more recommendation{hiddenRecCount !== 1 ? "s" : ""} available.
                    </p>
                    <UnlockBrandButton brandId={brandId} resumeReportId={isPartial ? reportId : undefined} />
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}

// MetricCard

function MetricCard({
  label,
  value,
  sub,
  mono = true,
  valueTooltip,
  valueTooltipPositionClassName,
}: {
  label: string;
  value: string;
  sub: string;
  mono?: boolean;
  valueTooltip?: string;
  valueTooltipPositionClassName?: string;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span>{label}</span>
          {valueTooltip ? (
            <span className="group relative inline-flex">
              <button
                type="button"
                aria-label={`${label} info`}
                className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-zinc-300 bg-white text-[10px] font-semibold normal-case leading-none text-zinc-500 transition-colors hover:border-zinc-400 hover:text-zinc-700"
              >
                i
              </button>
              <span
                className={[
                  "pointer-events-none absolute left-1/2 top-full z-[200] mt-2 hidden w-max max-w-[280px] -translate-x-1/2 whitespace-normal rounded-xl border border-zinc-200 bg-white px-4 py-2 text-center text-sm font-medium normal-case leading-relaxed text-zinc-700 shadow-lg group-hover:block group-focus-within:block",
                  valueTooltipPositionClassName ?? "",
                ].join(" ")}
              >
                {valueTooltip}
              </span>
            </span>
          ) : null}
        </span>
      </p>
      <p
        className={[
          "mt-2 text-2xl font-bold leading-none text-zinc-800",
          mono ? "font-mono" : "",
        ].join(" ")}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-zinc-400">{sub}</p>
    </div>
  );
}


