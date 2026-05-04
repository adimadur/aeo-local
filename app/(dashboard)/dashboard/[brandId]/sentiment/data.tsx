import { getCompletedBrandReports } from "@/lib/queries";
import { requireBrandAccess } from "@/lib/auth-guard";
import { SentimentCharts } from "./charts";

interface SentimentBreakdown {
  positive: number;
  neutral: number;
  negative: number;
}

interface ProviderResult {
  provider: string;
  sentiment: "positive" | "neutral" | "negative" | "none";
  mentioned: boolean;
  answer?: string;
}

interface QuestionEntry {
  question: string;
  category: string;
  results: ProviderResult[];
}

function providerLabel(provider: string): string {
  const p = provider.toLowerCase();
  if (p === "chatgpt") return "ChatGPT";
  if (p === "gemini") return "Gemini";
  if (p === "perplexity") return "Perplexity";
  return provider;
}

export async function SentimentData({ brandId }: { brandId: string }) {
  const [, allReports] = await Promise.all([
    requireBrandAccess(brandId),
    getCompletedBrandReports(brandId),
  ]);

  const reports = [...allReports].reverse(); // oldest first for time series

  // Time-series data: one point per report
  const timeSeriesData = reports.map((report, i) => {
    const s = report.sentiment as unknown as SentimentBreakdown;
    return {
      date: new Date(report.createdAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      }),
      index: i + 1,
      positive: s.positive ?? 0,
      neutral: s.neutral ?? 0,
      negative: s.negative ?? 0,
    };
  });

  // Per-LLM sentiment breakdown: tally sentiments from perQuestion
  const providers = ["chatgpt", "gemini", "perplexity"] as const;

  const llmSentiment = providers.map((provider) => {
    let positive = 0;
    let neutral = 0;
    let negative = 0;

    for (const report of reports) {
      const perQuestion = report.perQuestion as unknown as QuestionEntry[];
      for (const q of perQuestion) {
        const r = q.results.find((r) => r.provider.toLowerCase() === provider);
        if (r && r.mentioned) {
          if (r.sentiment === "positive") positive++;
          else if (r.sentiment === "negative") negative++;
          else neutral++;
        }
      }
    }

    return {
      provider:
        provider === "chatgpt"
          ? "ChatGPT"
          : provider === "gemini"
          ? "Gemini"
          : "Perplexity",
      positive,
      neutral,
      negative,
    };
  });

  // Latest completed report (reports is oldest-first after the .reverse() above).
  const latest = reports[reports.length - 1];
  const latestReportPrompts = latest
    ? (latest.perQuestion as unknown as QuestionEntry[]).map((q) => ({
        question: q.question,
        category: q.category,
        results: q.results.map((r) => ({
          provider: r.provider,
          providerLabel: providerLabel(r.provider),
          sentiment: r.sentiment,
          mentioned: r.mentioned,
          answer: r.answer ?? "",
        })),
      }))
    : [];
  const latestReportDateLabel = latest
    ? new Date(latest.createdAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "";

  if (reports.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
        <p className="text-sm text-zinc-400">
          No reports yet. Run a GEO analysis to see sentiment data.
        </p>
      </div>
    );
  }

  return (
    <SentimentCharts
      timeSeriesData={timeSeriesData}
      llmSentiment={llmSentiment}
      latestReportPrompts={latestReportPrompts}
      latestReportDateLabel={latestReportDateLabel}
    />
  );
}
