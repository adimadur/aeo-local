"use client";

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useBrandLimits } from "@/components/brand-limits-context";
import { UpgradeGate } from "@/components/upgrade-gate";
import {
  SENTIMENT_COLORS,
  type PromptSentiment,
} from "./prompt-sentiment-list";

type Sentiment = "positive" | "neutral" | "negative";

interface ProviderAnswer {
  question: string;
  category: string;
  sentiment: Sentiment;
  answer: string;
}

interface Props {
  provider: string;
  providerLabel: string;
  prompts: PromptSentiment[];
  onClose: () => void;
}

const SENTIMENT_META: Record<
  Sentiment,
  { label: string; color: string; bg: string; ring: string; text: string }
> = {
  positive: {
    label: "Positive",
    color: SENTIMENT_COLORS.positive,
    bg: "bg-green-50",
    ring: "ring-green-200",
    text: "text-green-700",
  },
  neutral: {
    label: "Neutral",
    color: SENTIMENT_COLORS.neutral,
    bg: "bg-zinc-100",
    ring: "ring-zinc-200",
    text: "text-zinc-700",
  },
  negative: {
    label: "Negative",
    color: SENTIMENT_COLORS.negative,
    bg: "bg-red-50",
    ring: "ring-red-200",
    text: "text-red-700",
  },
};

function AnswerCard({
  item,
  showResponse,
  onOpenFull,
}: {
  item: ProviderAnswer;
  showResponse: boolean;
  onOpenFull: (a: ProviderAnswer) => void;
}) {
  const meta = SENTIMENT_META[item.sentiment];
  return (
    <div
      className={`rounded-xl border bg-white p-4 transition-shadow hover:shadow-sm`}
      style={{ borderColor: meta.color + "33" }}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-800 leading-snug">
            {item.question}
          </p>
          <span className="mt-1.5 inline-block rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            {item.category}
          </span>
        </div>
        <span
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${meta.bg} ${meta.text} ${meta.ring}`}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: meta.color }}
          />
          {meta.label}
        </span>
      </div>
      {showResponse ? (
        <>
          <div className="rounded-lg bg-zinc-50 p-3 max-h-32 overflow-y-auto">
            <div className="prose prose-xs prose-zinc max-w-none text-xs leading-relaxed [&_h1]:text-sm [&_h2]:text-xs [&_h3]:text-xs [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0.5 [&_strong]:text-zinc-800">
              <ReactMarkdown>
                {item.answer || "No response received"}
              </ReactMarkdown>
            </div>
          </div>
          {item.answer && item.answer.length > 100 && (
            <button
              onClick={() => onOpenFull(item)}
              className="mt-2 flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 transition-colors"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
              </svg>
              View Full Response
            </button>
          )}
        </>
      ) : (
        <p className="text-xs text-zinc-400 italic">
          Unlock to read the full response.
        </p>
      )}
    </div>
  );
}

function FullResponseModal({
  providerLabel,
  question,
  answer,
  onClose,
}: {
  providerLabel: string;
  question: string;
  answer: string;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[80vh] mx-4 rounded-2xl bg-white shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-zinc-100">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {providerLabel}
            </p>
            <h3 className="text-sm font-bold text-zinc-900 mt-0.5 leading-snug">
              {question}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 flex items-center justify-center w-8 h-8 rounded-lg hover:bg-zinc-100 transition-colors text-zinc-400 hover:text-zinc-700"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="prose prose-sm prose-zinc max-w-none leading-relaxed [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-sm [&_strong]:text-zinc-800">
            <ReactMarkdown>{answer || "No response received"}</ReactMarkdown>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProviderDrilldown({
  provider,
  providerLabel,
  prompts,
  onClose,
}: Props) {
  const { limits } = useBrandLimits();
  const [filter, setFilter] = useState<"all" | Sentiment>("all");
  const [modal, setModal] = useState<ProviderAnswer | null>(null);

  const grouped = useMemo(() => {
    const buckets: Record<Sentiment, ProviderAnswer[]> = {
      positive: [],
      neutral: [],
      negative: [],
    };
    for (const p of prompts) {
      const r = p.results.find(
        (x) => x.provider.toLowerCase() === provider.toLowerCase(),
      );
      if (!r || !r.mentioned) continue;
      if (r.sentiment === "none") continue;
      buckets[r.sentiment].push({
        question: p.question,
        category: p.category,
        sentiment: r.sentiment,
        answer: r.answer,
      });
    }
    return buckets;
  }, [prompts, provider]);

  const counts = {
    positive: grouped.positive.length,
    neutral: grouped.neutral.length,
    negative: grouped.negative.length,
  };
  const total = counts.positive + counts.neutral + counts.negative;

  const visibleSentiments: Sentiment[] =
    filter === "all" ? ["positive", "neutral", "negative"] : [filter];

  const filterTab = (
    key: "all" | Sentiment,
    label: string,
    count: number,
    color?: string,
  ) => (
    <button
      key={key}
      onClick={() => setFilter(key)}
      className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
        filter === key
          ? "bg-zinc-900 text-white"
          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
      }`}
    >
      {color && (
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: color }}
        />
      )}
      <span>{label}</span>
      <span
        className={`font-mono text-[10px] ${
          filter === key ? "text-zinc-300" : "text-zinc-400"
        }`}
      >
        {count}
      </span>
    </button>
  );

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
      {modal && (
        <FullResponseModal
          providerLabel={providerLabel}
          question={modal.question}
          answer={modal.answer}
          onClose={() => setModal(null)}
        />
      )}

      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Provider drill-down
          </p>
          <h2 className="text-sm font-bold tracking-tight text-zinc-900 mt-0.5">
            {providerLabel} — sentiment breakdown
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            {total} answer{total === 1 ? "" : "s"} where the brand was mentioned ·{" "}
            <span className="text-green-600 font-medium">
              {counts.positive} positive
            </span>{" "}
            ·{" "}
            <span className="text-zinc-500 font-medium">
              {counts.neutral} neutral
            </span>{" "}
            ·{" "}
            <span className="text-red-600 font-medium">
              {counts.negative} negative
            </span>
          </p>
        </div>
        <button
          onClick={onClose}
          className="shrink-0 flex items-center justify-center w-8 h-8 rounded-lg hover:bg-zinc-100 transition-colors text-zinc-400 hover:text-zinc-700"
          aria-label="Close drill-down"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-5">
        {filterTab("all", "All", total)}
        {filterTab(
          "positive",
          "Positive",
          counts.positive,
          SENTIMENT_COLORS.positive,
        )}
        {filterTab(
          "neutral",
          "Neutral",
          counts.neutral,
          SENTIMENT_COLORS.neutral,
        )}
        {filterTab(
          "negative",
          "Negative",
          counts.negative,
          SENTIMENT_COLORS.negative,
        )}
      </div>

      <UpgradeGate
        allowed={limits.showPromptResponses}
        feature="Prompt Responses"
      >
        {total === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-8 text-center">
            <p className="text-xs text-zinc-400">
              {providerLabel} did not mention the brand in any answer.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {visibleSentiments.map((s) => {
              const meta = SENTIMENT_META[s];
              const items = grouped[s];
              if (items.length === 0) return null;
              return (
                <div key={s} className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-700">
                      {meta.label}
                    </h3>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {items.map((item, i) => (
                      <AnswerCard
                        key={`${s}-${i}`}
                        item={item}
                        showResponse={limits.showPromptResponses}
                        onOpenFull={setModal}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </UpgradeGate>
    </div>
  );
}
