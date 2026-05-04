"use client";

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { SSEEvent } from "@/lib/types";
import {
  PROMPTS_PER_CATEGORY,
  TOTAL_PROMPTS,
} from "@/lib/generation-constants";
import { UnlockBrandButton } from "@/components/unlock-brand-button";
import {
  PromptCategoryAccordion,
  type CategoryWithPrompts as AccordionCategory,
} from "@/components/prompt-category-accordion";
import { revalidateBrandCache } from "@/app/(dashboard)/dashboard/[brandId]/actions";

interface Brand {
  id: string;
  url: string;
  name: string;
  domain: string;
}

interface CategoryWithPrompts {
  id: string;
  name: string;
  prompts: { id: string; text: string; enabled: boolean; order: number }[];
}

interface PromptManagerProps {
  brandId: string;
  partialReportId: string;
  onConfirm: () => void;
}


interface Props {
  brand: Brand;
  /** When set, the run resumes a partial report (skips already-run prompts). */
  continueReportId?: string;
  /** Brand is locked → has never been paid for; viewing is gated. */
  isLocked: boolean;
  /** Has at least one unredeemed BrandReportCredit → eligible for a full run. */
  hasRunCredit: boolean;
  /** Auto-fire runReport() on mount (used after onboarding completes). */
  autostart: boolean;
  /** A full report already exists; re-run is disabled for now. */
  isRerunBlocked?: boolean;
}

type Phase = "crawling" | "generating" | "querying" | "analyzing";

const PHASES: { key: Phase; label: string }[] = [
  { key: "crawling", label: "Preparing" },
  { key: "generating", label: "Loading Prompts" },
  { key: "querying", label: "Running Prompts" },
  { key: "analyzing", label: "Analyzing" },
];

interface QuestionResult {
  question: string;
  category: string;
  providers: { provider: string; mentioned: boolean }[];
}

interface ProgressState {
  phase: Phase;
  current: number;
  total: number;
}

function PromptManager({ brandId, partialReportId, onConfirm }: PromptManagerProps) {
  const [categories, setCategories] = useState<CategoryWithPrompts[]>([]);
  const [ranQuestions, setRanQuestions] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [promptsRes, reportRes] = await Promise.all([
          fetch(`/api/brands/${brandId}/prompts`),
          fetch(`/api/reports/${partialReportId}/questions`),
        ]);
        const [promptsData, reportData] = await Promise.all([
          promptsRes.json(),
          reportRes.json(),
        ]);

        const alreadyRan = new Set<string>(
          (reportData.questions || []).map((q: { question: string }) => q.question)
        );
        setRanQuestions(alreadyRan);
        setCategories(promptsData.categories || []);
      } catch {
        setError("Failed to load prompts.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [brandId, partialReportId]);

  function addPrompt(categoryIndex: number) {
    setCategories((prev) => {
      const updated = [...prev];
      const cat = { ...updated[categoryIndex] };
      cat.prompts = [
        ...cat.prompts,
        { id: `new-${Date.now()}`, text: "", enabled: true, order: cat.prompts.length },
      ];
      updated[categoryIndex] = cat;
      return updated;
    });
  }

  function removePrompt(categoryIndex: number, promptIndex: number) {
    setCategories((prev) => {
      const updated = [...prev];
      const cat = { ...updated[categoryIndex] };
      cat.prompts = cat.prompts.filter((_, i) => i !== promptIndex);
      updated[categoryIndex] = cat;
      return updated;
    });
  }

  function updatePromptText(categoryIndex: number, promptIndex: number, text: string) {
    setCategories((prev) => {
      const updated = [...prev];
      const cat = { ...updated[categoryIndex] };
      cat.prompts = cat.prompts.map((p, i) =>
        i === promptIndex ? { ...p, text } : p
      );
      updated[categoryIndex] = cat;
      return updated;
    });
  }

  async function handleSaveAndRun() {
    for (const cat of categories) {
      for (const p of cat.prompts) {
        if (!p.text.trim()) {
          setError("All prompts must have text. Remove empty prompts or fill them in.");
          return;
        }
      }
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        categories: categories.map((cat) => ({
          categoryId: cat.id,
          prompts: cat.prompts.map((p) => ({
            id: p.id.startsWith("new-") ? undefined : p.id,
            text: p.text,
            enabled: true,
          })),
        })),
      };

      const res = await fetch(`/api/brands/${brandId}/prompts`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Failed to save prompts.");
        return;
      }

      onConfirm();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  // Transform categories into the shape expected by PromptCategoryAccordion
  // Must be called before any early returns (Rules of Hooks)
  const accordionCategories: AccordionCategory[] = useMemo(
    () =>
      categories.map((cat) => ({
        id: cat.id,
        name: cat.name,
        prompts: cat.prompts.map((p) => ({
          id: p.id,
          text: p.text,
          isRan: ranQuestions.has(p.text),
        })),
      })),
    [categories, ranQuestions],
  );

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="rounded-2xl border border-zinc-200 bg-white p-5 animate-pulse">
            <div className="h-4 w-40 rounded bg-zinc-200 mb-3" />
            <div className="space-y-2">
              {[1, 2].map((j) => (
                <div key={j} className="h-9 rounded-lg bg-zinc-100" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs text-zinc-500">
        Your preview ran <strong className="text-zinc-700">1 prompt per category</strong>.
        Review and customize the remaining prompts below, then click Run to complete
        your full report.
      </div>

      {error && (
        <p className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <PromptCategoryAccordion
        categories={accordionCategories}
        maxPromptsPerCategory={PROMPTS_PER_CATEGORY}
        onUpdateText={updatePromptText}
        onRemove={removePrompt}
        onAdd={addPrompt}
      />

      <div className="sticky bottom-0 bg-zinc-50/95 backdrop-blur border-t border-zinc-200 px-6 py-4 -mx-0 mt-2">
        <button
          type="button"
          onClick={handleSaveAndRun}
          disabled={saving}
          className="w-full rounded-xl bg-zinc-900 px-4 py-3 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-50"
        >
          {saving ? "Saving prompts…" : "Save & Run Full Report"}
        </button>
      </div>
    </div>
  );
}

export function NewReportClient({
  brand,
  continueReportId,
  isLocked,
  hasRunCredit,
  autostart,
  isRerunBlocked,
}: Props) {
  const router = useRouter();
  // Without an unredeemed run credit, the API only runs the 5-prompt preview.
  // Continuation always uses a credit so it's never a preview from the
  // user's perspective.
  const isPreviewMode = !hasRunCredit && !continueReportId;

  if (isRerunBlocked) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-zinc-900">Re-run analysis — coming soon</p>
        <p className="mt-1 text-xs text-zinc-500">
          Scheduled re-runs are not yet available. Check back soon.
        </p>
      </div>
    );
  }

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPhase, setCurrentPhase] = useState<Phase | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [questions, setQuestions] = useState<QuestionResult[]>([]);

  // Show prompt manager only when continuing a partial report with a run
  // credit AND the user is arriving cold (not autostarting). When
  // autostart=1 is set (post-Stripe redirect), we fire the run immediately
  // — the PromptManager would otherwise show its "Save & Run" button next
  // to a run that's already streaming, and clicking it would trigger a
  // duplicate POST.
  const [showPromptManager, setShowPromptManager] = useState(
    !!continueReportId && hasRunCredit && !autostart
  );

  const phaseIndex = currentPhase
    ? PHASES.findIndex((p) => p.key === currentPhase)
    : -1;

  const runReport = useCallback(async () => {
    setRunning(true);
    setError(null);
    setCurrentPhase(null);
    setStatusMessage("");
    setProgress(null);
    setQuestions([]);

    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: brand.url,
          brandId: brand.id,
          ...(continueReportId ? { continueReportId } : {}),
        }),
      });

      if (!res.ok || !res.body) {
        const json = await res.json().catch(() => ({}));
        // Race: another tab / click started a run first. Send the user to
        // its detail page where the polling "Generating…" view picks up.
        if (res.status === 409 && json.reportId) {
          router.replace(`/dashboard/${brand.id}/reports/${json.reportId}`);
          return;
        }
        throw new Error(json.error ?? "Failed to start report");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data: ")) continue;

          let event: SSEEvent;
          try {
            event = JSON.parse(line.slice(6)) as SSEEvent;
          } catch {
            continue;
          }

          switch (event.type) {
            case "run_started":
              // Server has persisted a row. Bust the client Router Cache
              // for every brand page so if the user navigates to Overview
              // (or Insights, Prompts, etc.) the fresh RSC fetch sees the
              // running row and renders the "Report generating…" banner.
              // Without this, prefetched pre-run payloads would serve
              // stale and the banner would silently not appear.
              revalidateBrandCache(brand.id).catch(() => {});
              break;

            case "status":
              setCurrentPhase(event.phase);
              setStatusMessage(event.message);
              break;

            case "progress":
              setProgress({
                phase: event.phase as Phase,
                current: event.current,
                total: event.total,
              });
              break;

            case "question":
              setQuestions((prev) => [
                ...prev,
                {
                  question: event.question,
                  category: event.category,
                  providers: [],
                },
              ]);
              break;

            case "result":
              setQuestions((prev) =>
                prev.map((q) =>
                  q.question === event.question
                    ? {
                        ...q,
                        providers: [
                          ...q.providers,
                          {
                            provider: event.provider,
                            mentioned: event.mentioned,
                          },
                        ],
                      }
                    : q
                )
              );
              break;

            case "report": {
              const reportData = event.data as { id?: string };
              const reportId = reportData.id;
              if (reportId) {
                // /api/report's finally only revalidates the Data Cache (Route
                // Handler revalidateTag); the client Router Cache still holds
                // the prefetched detail page. Awaiting the Server Action here
                // sets the cache-invalidation header on its response so
                // router.push lands on a fresh render — without it, users see
                // the stale 5-prompt preview after a continuation finishes
                // until they hard-refresh 2-3 times.
                await revalidateBrandCache(brand.id).catch(() => {});
                router.push(`/dashboard/${brand.id}/reports/${reportId}`);
                router.refresh();
              } else {
                setError("Report saved but no ID returned.");
                setRunning(false);
              }
              break;
            }

            case "error":
              setError(event.message);
              setRunning(false);
              break;
          }
        }
      }
    } catch (err) {
      setError((err as Error).message);
      setRunning(false);
    }
  }, [brand, router, continueReportId]);

  // Auto-fire on mount when arriving from onboarding with ?autostart=1.
  // Guarded with a ref so React StrictMode (double-effect in dev) doesn't
  // double-fire and burn LLM calls.
  const autostartFiredRef = useRef(false);
  useEffect(() => {
    if (!autostart || autostartFiredRef.current) return;
    autostartFiredRef.current = true;
    runReport();
  }, [autostart, runReport]);

  const progressPct =
    progress && progress.total > 0
      ? Math.round((progress.current / progress.total) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-6 p-8 max-w-3xl">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          {continueReportId
            ? "Continue Report"
            : isPreviewMode
              ? "Free Preview Report"
              : "Run GEO Analysis"}
        </h1>
        <p className="text-sm text-zinc-500">
          {continueReportId ? (
            "Resuming previous report — only the unrun prompts will be run."
          ) : (
            <>
              Analyzing{" "}
              <span className="font-medium text-zinc-700">{brand.name}</span> —{" "}
              <span className="font-mono text-xs">{brand.url}</span>
            </>
          )}
        </p>
      </div>

      {/* Preview-mode explainer banner — shown before the run fires so the
          user knows what "preview" means and can choose to unlock instead.
          Hidden once the stream starts; the inline progress UI is enough
          and the unlock CTA would just be visual noise mid-run. */}
      {isPreviewMode && !running && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-3">
            <svg
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20 10 10 0 000-20z" />
            </svg>
            <div className="flex-1">
              <p className="text-sm font-semibold text-amber-900">
                {isLocked ? "You're running a free preview" : "No run credit available"}
              </p>
              <p className="mt-1 text-xs text-amber-800">
                {isLocked ? (
                  <>
                    Only the first category&apos;s {PROMPTS_PER_CATEGORY} prompts will run against
                    ChatGPT, Gemini, and Perplexity. To run all {TOTAL_PROMPTS} prompts
                    and unlock Insights, Sentiment, Citations, and PDF download, make
                    a one-time payment for this brand.
                  </>
                ) : (
                  <>
                    You&apos;ve already used your run credit on a previous report. Buy another
                    $29 credit to run all {TOTAL_PROMPTS} prompts again and refresh
                    every metric. Your existing report data stays available either way.
                  </>
                )}
              </p>
              <div className="mt-3">
                <UnlockBrandButton brandId={brand.id} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Prompt management step for continuations */}
      {showPromptManager && continueReportId && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-zinc-900">Review Remaining Prompts</h2>
            <p className="text-sm text-zinc-500">
              Customize the 20 remaining prompts before running your full analysis.
            </p>
          </div>
          <PromptManager
            brandId={brand.id}
            partialReportId={continueReportId}
            onConfirm={() => {
              setShowPromptManager(false);
              runReport();
            }}
          />
        </div>
      )}

      {/* Show start button / progress UI only when not in prompt manager */}
      {!showPromptManager && !running && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 flex flex-col gap-4">
          <p className="text-sm text-zinc-500">
            {continueReportId
              ? "This will run the remaining prompts and merge them into your existing report. Takes 2–5 minutes."
              : isPreviewMode
                ? `Preview run — ${PROMPTS_PER_CATEGORY} prompts × 3 LLMs. Takes about 1 minute.`
                : "This will crawl your site, generate prompts, run them on ChatGPT, Gemini, and Perplexity, then produce a full GEO report. This takes 2–5 minutes."}
          </p>
          {error && (
            <p className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            onClick={runReport}
            className="self-start rounded-xl bg-zinc-900 px-6 py-3 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-50"
          >
            {continueReportId
              ? "Continue report"
              : isPreviewMode
                ? `Run preview (${PROMPTS_PER_CATEGORY} prompts)`
                : "Run GEO Analysis"}
          </button>
        </div>
      )}

      {/* Progress UI - only when not in prompt manager */}
      {!showPromptManager && running && (
        <div className="flex flex-col gap-4">
          {/* Phase stepper */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-6">
            <div className="flex items-center gap-0">
              {PHASES.map((phase, idx) => {
                const isDone = idx < phaseIndex;
                const isActive = idx === phaseIndex;

                return (
                  <div key={phase.key} className="flex items-center flex-1 last:flex-none">
                    <div className="flex flex-col items-center gap-1.5">
                      <div
                        className={[
                          "flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                          isDone
                            ? "bg-zinc-900 text-white"
                            : isActive
                            ? "bg-zinc-900 text-white ring-4 ring-zinc-900/20"
                            : "bg-zinc-100 text-zinc-400",
                        ].join(" ")}
                      >
                        {isDone ? (
                          <svg
                            className="h-4 w-4"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2.5}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M5 13l4 4L19 7"
                            />
                          </svg>
                        ) : isActive ? (
                          <span className="animate-pulse">{idx + 1}</span>
                        ) : (
                          <span>{idx + 1}</span>
                        )}
                      </div>
                      <span
                        className={[
                          "text-xs font-medium whitespace-nowrap",
                          isActive
                            ? "text-zinc-900"
                            : isDone
                            ? "text-zinc-600"
                            : "text-zinc-400",
                        ].join(" ")}
                      >
                        {phase.label}
                      </span>
                    </div>

                    {/* Connector line */}
                    {idx < PHASES.length - 1 && (
                      <div
                        className={[
                          "h-px flex-1 mx-2 mb-5 transition-colors",
                          idx < phaseIndex ? "bg-zinc-900" : "bg-zinc-200",
                        ].join(" ")}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Status message with spinner during analyzing */}
            {statusMessage && (
              <div className="mt-4 flex items-center gap-2">
                {phaseIndex === 3 && (
                  <svg className="h-4 w-4 animate-spin text-zinc-400" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-20" />
                    <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                )}
                <p className="text-sm text-zinc-500">{statusMessage}</p>
              </div>
            )}
          </div>

          {/* Progress bar */}
          {progress && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-zinc-500 uppercase tracking-wide">
                  {progress.phase === "crawling" ? "Pages crawled" : "Prompts processed"}
                </span>
                <span className="font-mono text-xs text-zinc-700">
                  {progress.current}
                  <span className="text-zinc-400">/{progress.total}</span>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className="h-full rounded-full bg-zinc-900 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Live prompt list */}
          {questions.length > 0 && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-6">
              <h2 className="text-sm font-semibold text-zinc-700 mb-4">
                Prompts{" "}
                <span className="font-mono text-zinc-400 font-normal">
                  ({questions.length})
                </span>
              </h2>
              <div className="flex flex-col gap-2 max-h-[360px] overflow-y-auto pr-1">
                {questions.map((q, i) => {
                  const allDone = q.providers.length === 3;
                  const mentionCount = q.providers.filter(
                    (p) => p.mentioned
                  ).length;

                  return (
                    <div
                      key={i}
                      className="flex items-start gap-3 rounded-xl border border-zinc-100 bg-zinc-50 px-4 py-3"
                    >
                      <div className="flex gap-1 mt-0.5 shrink-0">
                        {allDone ? (
                          q.providers.map((p) => (
                            <span
                              key={p.provider}
                              className={[
                                "h-2 w-2 rounded-full",
                                p.mentioned ? "bg-green-500" : "bg-red-400",
                              ].join(" ")}
                              title={`${p.provider}: ${p.mentioned ? "mentioned" : "not mentioned"}`}
                            />
                          ))
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-zinc-300 animate-pulse" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-zinc-700 leading-snug">
                          {q.question}
                        </p>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="text-xs text-zinc-400 capitalize">
                            {q.category}
                          </span>
                          {allDone && (
                            <span
                              className={[
                                "text-xs font-medium",
                                mentionCount === 0
                                  ? "text-zinc-400"
                                  : mentionCount === 3
                                  ? "text-zinc-900"
                                  : "text-zinc-600",
                              ].join(" ")}
                            >
                              {mentionCount}/3 mentioned
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

