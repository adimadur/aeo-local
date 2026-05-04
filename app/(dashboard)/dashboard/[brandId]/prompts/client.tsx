"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import type { ReportSnapshot, PromptWithResponses } from "./data";
import { useBrandLimits } from "@/components/brand-limits-context";
import { UnlockBrandButton } from "@/components/unlock-brand-button";
import { UpgradeGate } from "@/components/upgrade-gate";

type Category = "all" | string;

function MentionBadge({ type }: { type: "direct" | "contextual" | "none" }) {
  if (type === "direct")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-700 ring-1 ring-zinc-200/50">
        <span className="h-1 w-1 rounded-full bg-zinc-500" />
        Direct
      </span>
    );
  if (type === "contextual")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 ring-1 ring-zinc-200/50">
        <span className="h-1 w-1 rounded-full bg-zinc-400" />
        Contextual
      </span>
    );
  return (
    <span className="inline-flex items-center rounded-full bg-zinc-50 px-2 py-0.5 text-[10px] font-medium text-zinc-400 ring-1 ring-zinc-200/50">
      Not found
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="relative w-full max-w-2xl max-h-[80vh] mx-4 rounded-2xl bg-white shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100">
          <h3 className="text-sm font-bold text-zinc-900">{provider} — Full Response</h3>
          <button onClick={onClose} className="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-zinc-100 transition-colors text-zinc-400 hover:text-zinc-700">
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

function PromptCard({ prompt, showResponses }: { prompt: PromptWithResponses; showResponses: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [modalResponse, setModalResponse] = useState<{ provider: string; answer: string } | null>(null);

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden transition-shadow hover:shadow-sm">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left px-5 py-4 flex items-start gap-3 transition-colors hover:bg-zinc-50/50"
      >
        <span
          className={`mt-1 shrink-0 text-zinc-300 transition-transform duration-200 ${expanded ? "rotate-90" : ""}`}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M4 2l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-800 leading-snug">{prompt.question}</p>
          <div className="flex items-center gap-2 mt-1.5">
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              {prompt.category}
            </span>
            <span className="text-[10px] text-zinc-400">
              Mention rate: <span className="font-semibold text-zinc-600">{prompt.mentionRate}%</span>
            </span>
          </div>
        </div>
        <div className="flex gap-1.5 shrink-0 mt-0.5">
          {prompt.responses.map((r) => (
            <MentionBadge key={r.provider} type={r.mentionType} />
          ))}
        </div>
      </button>

      {modalResponse && (
        <ResponseModal
          provider={modalResponse.provider}
          answer={modalResponse.answer}
          onClose={() => setModalResponse(null)}
        />
      )}

      {expanded && (
        <div className="border-t border-zinc-100 bg-zinc-50/30">
          <UpgradeGate allowed={showResponses} feature="Prompt Responses">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-px bg-zinc-100">
              {prompt.responses.map((r) => (
                <div key={r.provider} className="bg-white p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-800">{r.providerLabel}</span>
                    <MentionBadge type={r.mentionType} />
                  </div>
                  {r.mentionType !== "none" && r.sentiment !== "none" && (
                    <span className={`self-start rounded-md px-1.5 py-0.5 text-[10px] font-medium capitalize ${
                      r.sentiment === "positive" ? "bg-zinc-100 text-zinc-700" :
                      r.sentiment === "negative" ? "bg-zinc-100 text-zinc-600" :
                      "bg-zinc-100 text-zinc-500"
                    }`}>
                      {r.sentiment}
                    </span>
                  )}
                  {r.citations.length > 0 && (
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">Citations ({r.citations.length})</p>
                      <div className="flex flex-wrap gap-1">
                        {r.citations.slice(0, 5).map((c, i) => (
                          <span key={i} className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${c.isTarget ? "bg-zinc-200 text-zinc-900 ring-1 ring-zinc-300/50" : "bg-zinc-50 text-zinc-500"}`}>
                            {c.domain}{c.isTarget && " (you)"}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="rounded-lg bg-zinc-50 p-3 flex-1 max-h-48 overflow-y-auto">
                    <div className="prose prose-xs prose-zinc max-w-none text-xs leading-relaxed [&_h1]:text-sm [&_h2]:text-xs [&_h3]:text-xs [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_h1]:mt-2 [&_h2]:mt-2 [&_h3]:mt-1 [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0.5 [&_strong]:text-zinc-800">
                      <ReactMarkdown>{r.answer || "No response received"}</ReactMarkdown>
                    </div>
                  </div>
                  {r.answer && r.answer.length > 100 && (
                    <button
                      onClick={() => setModalResponse({ provider: r.providerLabel, answer: r.answer })}
                      className="self-start flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 transition-colors"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                      </svg>
                      View Full Response
                    </button>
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

// --- Main ---

export function PromptsClient({ snapshots }: { snapshots: ReportSnapshot[] }) {
  const { limits, brandId } = useBrandLimits();
  const plan = limits;
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [activeCategory, setActiveCategory] = useState<Category>("all");

  const current = snapshots[selectedIndex];
  if (!current) return null;

  const categories = [...new Set(current.prompts.map((p) => p.category))];

  const filtered =
    activeCategory === "all"
      ? current.prompts
      : current.prompts.filter((q) => q.category === activeCategory);

  return (
    <div className="flex flex-col gap-4">
      {/* Date selector — horizontal scroll pills */}
      {snapshots.length > 1 && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Report Timeline
            </p>
            <span className="text-xs text-zinc-400">
              {snapshots.length} report{snapshots.length !== 1 ? "s" : ""}
            </span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {snapshots.map((snap, i) => (
              <button
                key={snap.id}
                onClick={() => {
                  setSelectedIndex(i);
                  setActiveCategory("all");
                }}
                className={`shrink-0 rounded-xl px-4 py-2.5 text-left transition-all ${
                  i === selectedIndex
                    ? "bg-zinc-900 text-white shadow-sm"
                    : "bg-zinc-50 border border-zinc-200 text-zinc-600 hover:bg-zinc-100 hover:border-zinc-300"
                }`}
              >
                <span className="text-xs font-medium block">{snap.dateLabel}</span>
                <span className={`font-mono text-lg font-bold block mt-0.5 ${
                  i === selectedIndex ? "text-white" : "text-zinc-800"
                }`}>
                  {snap.score}%
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Single report info */}
      {snapshots.length === 1 && (
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          Report from {current.dateLabel} — Score: {current.score}%
        </div>
      )}

      {/* Category tabs */}
      <div className="flex flex-wrap gap-1.5">
        <button
          onClick={() => setActiveCategory("all")}
          className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
            activeCategory === "all" ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          All
        </button>
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
              activeCategory === cat ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Prompt cards — visible prompts + blurred placeholders for hidden */}
      <div className="flex flex-col gap-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
            <p className="text-sm text-zinc-400">No questions in this category.</p>
          </div>
        ) : (
          <>
            {/* Show visible (non-hidden) prompts */}
            {filtered
              .filter((q) => !q.hidden)
              .map((q, i) => (
                <PromptCard key={`${current.id}-${i}`} prompt={q} showResponses={plan.showPromptResponses} />
              ))}

            {/* Blurred dummy placeholders for hidden prompts */}
            {filtered.some((q) => q.hidden) && (
              <div className="relative">
                {/* Dummy rows — look like real prompts but blurred */}
                <div className="flex flex-col gap-3 blur-[6px] select-none pointer-events-none">
                  {filtered
                    .filter((q) => q.hidden)
                    .slice(0, 4)
                    .map((q, i) => (
                      <div key={`hidden-${i}`} className="rounded-2xl border border-zinc-200 bg-white px-5 py-4">
                        <div className="flex items-start gap-3">
                          <span className="mt-1 text-zinc-300">
                            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                              <path d="M4 2l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </span>
                          <div className="flex-1">
                            <p className="text-sm text-zinc-700">{q.question}</p>
                            <div className="flex items-center gap-2 mt-1.5">
                              <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500">{q.category}</span>
                              <span className="text-[10px] text-zinc-400">Mention rate: 78%</span>
                            </div>
                          </div>
                          <div className="flex gap-1.5">
                            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] text-zinc-500">Direct</span>
                            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] text-zinc-500">Direct</span>
                            <span className="rounded-full bg-zinc-50 px-2 py-0.5 text-[10px] text-zinc-400">Not found</span>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>

                {/* Upgrade overlay */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="flex flex-col items-center gap-3 text-center bg-white/80 backdrop-blur-sm rounded-2xl px-8 py-6 shadow-lg border border-zinc-200">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white">
                      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-zinc-900">
                        +{filtered.filter((q) => q.hidden).length} more prompts
                      </p>
                      <p className="text-xs text-zinc-500 mt-1">
                        You've seen 3 of 5 preview prompts. Unlock to run the full 40-prompt scan
                      </p>
                    </div>
                    {brandId && (
                      <UnlockBrandButton
                        brandId={brandId}
                        className="rounded-xl bg-zinc-900 px-5 py-2 text-xs font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98]"
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <p className="text-xs text-zinc-400">
        {filtered.length} prompt{filtered.length !== 1 ? "s" : ""} — viewing {current.dateLabel}
      </p>
    </div>
  );
}
