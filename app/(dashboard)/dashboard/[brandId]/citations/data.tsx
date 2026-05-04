import { getCompletedBrandReports } from "@/lib/queries";
import { requireBrandAccess } from "@/lib/auth-guard";
import { CitationsCharts } from "./charts";

interface PerLLMEntry {
  provider: string;
  score: number;
  mentionCount: number;
  citationCount: number;
}

interface CompetitorEntry {
  name: string;
  mentionCount: number;
  citationCount: number;
}

interface CitationEntry {
  url: string;
  domain: string;
  position: number;
  isTarget: boolean;
}

interface ProviderResult {
  provider: string;
  mentioned: boolean;
  citations: CitationEntry[];
}

interface QuestionEntry {
  question: string;
  results: ProviderResult[];
}

export async function CitationsData({ brandId }: { brandId: string }) {
  const [, allReports] = await Promise.all([
    requireBrandAccess(brandId),
    getCompletedBrandReports(brandId),
  ]);
  const reports = [...allReports].reverse();

  // Citation rate over time
  const citationTimeSeries = reports.map((report, i) => ({
    date: new Date(report.createdAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    index: i + 1,
    citationRate: Math.round(report.citationRate),
  }));

  // Per-LLM citation count (aggregate across all reports)
  const providers = ["chatgpt", "gemini", "perplexity"] as const;
  const llmCitations = providers.map((provider) => {
    let total = 0;
    for (const report of reports) {
      const perLLM = report.perLLM as unknown as PerLLMEntry[];
      const entry = perLLM.find((e) => e.provider.toLowerCase() === provider);
      if (entry) total += entry.citationCount;
    }
    return {
      provider:
        provider === "chatgpt"
          ? "ChatGPT"
          : provider === "gemini"
          ? "Gemini"
          : "Perplexity",
      citations: total,
    };
  });

  // Competitor domains — aggregate from competitors field
  const domainMap = new Map<string, number>();
  for (const report of reports) {
    const competitors = report.competitors as unknown as CompetitorEntry[];
    for (const comp of competitors) {
      if (comp.citationCount > 0) {
        const key = comp.name;
        domainMap.set(key, (domainMap.get(key) ?? 0) + comp.citationCount);
      }
    }
  }

  const topDomains = Array.from(domainMap.entries())
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  if (reports.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
        <p className="text-sm text-zinc-400">
          No reports yet. Run a GEO analysis to see citation data.
        </p>
      </div>
    );
  }

  return (
    <CitationsCharts
      citationTimeSeries={citationTimeSeries}
      llmCitations={llmCitations}
      topDomains={topDomains}
    />
  );
}
