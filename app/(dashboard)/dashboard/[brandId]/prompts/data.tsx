import { getCompletedBrandReports } from "@/lib/queries";
import { requireBrandAccess } from "@/lib/auth-guard";
import { PromptsClient } from "./client";

interface ProviderResult {
  provider: string;
  mentioned: boolean;
  mentionType: "direct" | "contextual" | "none";
  sentiment: "positive" | "neutral" | "negative" | "none";
  answer: string;
  score: number;
  keywords: { keyword: string; count: number; position: string }[];
  citations: {
    url: string;
    domain: string;
    position: number;
    isTarget: boolean;
  }[];
}

interface QuestionEntry {
  question: string;
  category: string;
  results: ProviderResult[];
}

export interface PromptResponse {
  provider: string;
  providerLabel: string;
  mentionType: "direct" | "contextual" | "none";
  sentiment: string;
  answer: string;
  citations: { domain: string; isTarget: boolean }[];
}

export interface PromptWithResponses {
  question: string;
  category: string;
  mentionRate: number;
  bestProvider: string;
  hidden?: boolean; // server-side flag — prompt is gated behind paid plan
  responses: PromptResponse[];
}

export interface ReportSnapshot {
  id: string;
  date: string; // ISO string
  dateLabel: string; // "Apr 15, 2026"
  score: number;
  prompts: PromptWithResponses[];
}

const PROVIDER_LABELS: Record<string, string> = {
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  perplexity: "Perplexity",
};

export async function PromptsData({ brandId }: { brandId: string }) {
  // Ownership + brand-unlock check (cached with the parent page).
  const [{ limits }, allReports] = await Promise.all([
    requireBrandAccess(brandId),
    getCompletedBrandReports(brandId),
  ]);
  const plan = limits;

  if (allReports.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
        <p className="text-sm text-zinc-400">
          No reports yet. Run a GEO analysis to see prompts and responses.
        </p>
      </div>
    );
  }

  // Aggregate mention rates across ALL reports
  const mentionRates = new Map<
    string,
    {
      mentions: number;
      total: number;
      bestProvider: string;
      bestCount: number;
    }
  >();

  for (const report of allReports) {
    const questions = report.perQuestion as unknown as QuestionEntry[];
    for (const q of questions) {
      if (!mentionRates.has(q.question)) {
        mentionRates.set(q.question, {
          mentions: 0,
          total: 0,
          bestProvider: "—",
          bestCount: 0,
        });
      }
      const entry = mentionRates.get(q.question)!;
      const providerCounts = new Map<string, number>();
      for (const r of q.results) {
        entry.total++;
        if (r.mentioned) {
          entry.mentions++;
          providerCounts.set(
            r.provider,
            (providerCounts.get(r.provider) || 0) + 1
          );
        }
      }
      for (const [provider, count] of providerCounts) {
        if (count > entry.bestCount) {
          entry.bestCount = count;
          entry.bestProvider = PROVIDER_LABELS[provider] || provider;
        }
      }
    }
  }

  // Build snapshots for each report (newest first)
  const snapshots: ReportSnapshot[] = allReports.map((report) => {
    const perQuestion = report.perQuestion as unknown as QuestionEntry[];
    const dateObj = new Date(report.createdAt);

    const prompts: PromptWithResponses[] = perQuestion.map((q) => {
      const rateData = mentionRates.get(q.question);
      const mentionRate =
        rateData && rateData.total > 0
          ? Math.round((rateData.mentions / rateData.total) * 100)
          : 0;

      return {
        question: q.question,
        category: q.category,
        mentionRate,
        bestProvider: rateData?.bestProvider || "—",
        responses: q.results.map((r) => ({
          provider: r.provider,
          providerLabel: PROVIDER_LABELS[r.provider] || r.provider,
          mentionType: r.mentionType,
          sentiment: r.sentiment,
          // Server-side: strip answer text for free users
          answer: plan.showPromptResponses ? (r.answer || "") : "",
          citations: plan.showPromptResponses
            ? (r.citations || []).map((c) => ({
                domain: c.domain,
                isTarget: c.isTarget,
              }))
            : [],
        })),
      };
    });

    prompts.sort((a, b) => b.mentionRate - a.mentionRate);

    // Server-side: limit visible prompts based on plan config
    const visibleCount = plan.visiblePromptsInVolumes === -1
      ? prompts.length
      : plan.visiblePromptsInVolumes;

    return {
      id: report.id,
      date: dateObj.toISOString(),
      dateLabel: dateObj.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      score: report.overallScore,
      prompts: prompts.map((p, i) => ({
        ...p,
        // Hidden prompts: strip all data server-side, mark as hidden for client
        hidden: i >= visibleCount,
        ...(i >= visibleCount
          ? {
              mentionRate: 0,
              bestProvider: "",
              responses: p.responses.map((r) => ({
                ...r,
                answer: "",
                citations: [],
                sentiment: "none",
              })),
            }
          : {}),
      })),
    };
  });

  return <PromptsClient snapshots={snapshots} />;
}
