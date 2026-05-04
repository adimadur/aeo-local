"use client";

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useBrandLimits } from "@/components/brand-limits-context";
import { UpgradeGate } from "@/components/upgrade-gate";

export const SENTIMENT_COLORS = {
  positive: "#22c55e",
  neutral: "#d4d4d8",
  negative: "#ef4444",
} as const;

type Sentiment = "positive" | "neutral" | "negative" | "none";

export interface PromptResult {
  provider: string;
  providerLabel: string;
  sentiment: Sentiment;
  mentioned: boolean;
  answer: string;
}

export interface PromptSentiment {
  question: string;
  category: string;
  results: PromptResult[];
}

interface Props {
  prompts: PromptSentiment[];
  dateLabel: string;
}

function SentimentDot({ sentiment }: { sentiment: Sentiment }) {
  if (sentiment === "none") {
    return (
      <span
        className="inline-block h-2 w-2 rounded-full bg-zinc-200 ring-1 ring-inset ring-zinc-300/60"
        title="Not mentioned"
      />
    );
  }
  const color =
    sentiment === "positive"
      ? SENTIMENT_COLORS.positive
      : sentiment === "negative"
      ? SENTIMENT_COLORS.negative
      : SENTIMENT_COLORS.neutral;
  return (
    <span
      className="inline-block h-2 w-2 rounded-full"
      style={{ backgroundColor: color }}
      title={sentiment}
    />
  );
}

function SentimentBadge({
  sentiment,
  mentioned,
}: {
  sentiment: Sentiment;
  mentioned: boolean;
}) {
  if (!mentioned || sentiment === "none") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-50 px-2 py-0.5 text-[10px] font-medium text-zinc-400 ring-1 ring-zinc-200/70">
        <span className="h-1.5 w-1.5 rounded-full bg-zinc-300" />
        Not mentioned
      </span>
    );
  }
  if (sentiment === "positive") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-semibold capitalize text-green-700 ring-1 ring-green-200">
        <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
        Positive
      </span>
    );
  }
  if (sentiment === "negative") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold capitalize text-red-700 ring-1 ring-red-200">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
        Negative
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold capitalize text-zinc-600 ring-1 ring-zinc-200">
      <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
      Neutral
    </span>
  );
}

function ResponseModal({
  provider,
  answer,
  onClose,
}: {
  provider: string;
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
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h3 className="text-sm font-bold text-zinc-900">
            {provider} — Full Response
          </h3>
          <button
            onClick={onClose}
            className="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-zinc-100 transition-colors text-zinc-400 hover:text-zinc-700"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="prose prose-sm prose-zinc max-w-none leading-relaxed [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-sm [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_strong]:text-zinc-800">
            <ReactMarkdown>{answer || "No response received"}</ReactMarkdown>
          </div>
        </div>
      </div>
    </div>
  );
}

function PromptRow({
  prompt,
  showResponses,
}: {
  prompt: PromptSentiment;
  showResponses: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [modal, setModal] = useState<{ provider: string; answer: string } | null>(
    null,
  );

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden transition-shadow hover:shadow-sm">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left px-5 py-4 flex items-start gap-3 transition-colors hover:bg-zinc-50/50"
      >
        <span
          className={`mt-1 shrink-0 text-zinc-300 transition-transform duration-200 ${
            expanded ? "rotate-90" : ""
          }`}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path
              d="M4 2l4 4-4 4"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-800 leading-snug">
            {prompt.question}
          </p>
          <div className="flex items-center gap-2 mt-1.5">
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              {prompt.category}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 mt-1.5">
          {prompt.results.map((r) => (
            <span
              key={r.provider}
              className="flex items-center gap-1 text-[10px] font-medium text-zinc-400"
              title={`${r.providerLabel}: ${
                !r.mentioned || r.sentiment === "none" ? "not mentioned" : r.sentiment
              }`}
            >
              <SentimentDot sentiment={r.mentioned ? r.sentiment : "none"} />
              <span className="hidden sm:inline">
                {r.providerLabel.slice(0, 3)}
              </span>
            </span>
          ))}
        </div>
      </button>

      {modal && (
        <ResponseModal
          provider={modal.provider}
          answer={modal.answer}
          onClose={() => setModal(null)}
        />
      )}

      {expanded && (
        <div className="border-t border-zinc-100 bg-zinc-50/30">
          <UpgradeGate allowed={showResponses} feature="Prompt Responses">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-px bg-zinc-100">
              {prompt.results.map((r) => (
                <div
                  key={r.provider}
                  className="bg-white p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-800">
                      {r.providerLabel}
                    </span>
                    <SentimentBadge
                      sentiment={r.sentiment}
                      mentioned={r.mentioned}
                    />
                  </div>
                  {!r.mentioned || r.sentiment === "none" ? (
                    <div className="rounded-lg bg-zinc-50 p-3 flex-1 text-xs italic text-zinc-400">
                      Brand not mentioned in this response.
                    </div>
                  ) : (
                    <>
                      <div className="rounded-lg bg-zinc-50 p-3 flex-1 max-h-48 overflow-y-auto">
                        <div className="prose prose-xs prose-zinc max-w-none text-xs leading-relaxed [&_h1]:text-sm [&_h2]:text-xs [&_h3]:text-xs [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_h1]:mt-2 [&_h2]:mt-2 [&_h3]:mt-1 [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0.5 [&_strong]:text-zinc-800">
                          <ReactMarkdown>
                            {r.answer || "No response received"}
                          </ReactMarkdown>
                        </div>
                      </div>
                      {r.answer && r.answer.length > 100 && (
                        <button
                          onClick={() =>
                            setModal({
                              provider: r.providerLabel,
                              answer: r.answer,
                            })
                          }
                          className="self-start flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 transition-colors"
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
                  )}
                </div>
              ))}
            </div>
          </UpgradeGate>
        </div>
      )}
    </div>
  );
}

export function PromptSentimentList({ prompts, dateLabel }: Props) {
  const { limits } = useBrandLimits();
  const [filter, setFilter] = useState<"all" | "positive" | "negative" | "neutral">(
    "all",
  );

  // All chip-counts are in provider-result units (one per prompt × provider),
  // so positive + neutral + negative + (mentions with no sentiment) = total.
  const counts = useMemo(() => {
    let positive = 0;
    let neutral = 0;
    let negative = 0;
    let total = 0;
    for (const p of prompts) {
      for (const r of p.results) {
        total++;
        if (!r.mentioned || r.sentiment === "none") continue;
        if (r.sentiment === "positive") positive++;
        else if (r.sentiment === "negative") negative++;
        else neutral++;
      }
    }
    return { positive, neutral, negative, total };
  }, [prompts]);

  const filtered = useMemo(() => {
    if (filter === "all") return prompts;
    return prompts.filter((p) =>
      p.results.some(
        (r) => r.mentioned && r.sentiment === filter,
      ),
    );
  }, [prompts, filter]);

  if (prompts.length === 0) return null;

  const filterTab = (
    key: "all" | "positive" | "negative" | "neutral",
    label: string,
    count?: number,
    dotColor?: string,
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
      {dotColor && (
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: dotColor }}
        />
      )}
      <span>{label}</span>
      {count !== undefined && (
        <span
          className={`font-mono text-[10px] ${
            filter === key ? "text-zinc-300" : "text-zinc-400"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );

  return (
    <div className="rounded-2xl border border-zinc-100 bg-white p-6 shadow-sm">
      <div className="flex items-baseline justify-between mb-4">
        <div className="flex items-center gap-1.5">
          <h2 className="text-sm font-bold tracking-tight text-zinc-900">
            Prompt-level Sentiment
          </h2>
          <span className="group relative inline-flex">
            <button
              type="button"
              aria-label="What do these counts mean?"
              className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-zinc-300 bg-white text-[10px] font-semibold leading-none text-zinc-500 transition-colors hover:border-zinc-400 hover:text-zinc-700"
            >
              i
            </button>
            <span className="pointer-events-none absolute left-1/2 top-full z-[200] mt-2 hidden w-max max-w-[280px] -translate-x-1/2 whitespace-normal rounded-xl border border-zinc-200 bg-white px-4 py-2 text-center text-sm font-medium leading-relaxed text-zinc-700 shadow-lg group-hover:block group-focus-within:block">
              For each prompt and AI provider, the tone in which your brand
              was discussed — positive, neutral, or negative. Filter to see
              which prompts triggered which reaction.
            </span>
          </span>
        </div>
        <p className="text-xs text-zinc-400">
          Latest report{dateLabel ? ` · ${dateLabel}` : ""}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-4">
        {filterTab("all", "All", counts.total)}
        {filterTab("positive", "Positive", counts.positive, SENTIMENT_COLORS.positive)}
        {filterTab("neutral", "Neutral", counts.neutral, SENTIMENT_COLORS.neutral)}
        {filterTab("negative", "Negative", counts.negative, SENTIMENT_COLORS.negative)}
      </div>

      <div className="flex flex-col gap-2">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-6 text-center">
            <p className="text-xs text-zinc-400">
              No prompts in this sentiment bucket.
            </p>
          </div>
        ) : (
          filtered.map((p, i) => (
            <PromptRow
              key={`${i}-${p.question}`}
              prompt={p}
              showResponses={limits.showPromptResponses}
            />
          ))
        )}
      </div>
    </div>
  );
}
