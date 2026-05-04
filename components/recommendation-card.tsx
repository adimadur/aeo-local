"use client";

import { useState } from "react";
import type { Recommendation, RemediationStep } from "@/lib/types";

interface Props {
  recommendation: Recommendation;
  defaultExpanded?: boolean;
}

function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50"
    >
      {copied ? "Copied" : label}
    </button>
  );
}

function CodeBlock({ value }: { value: string }) {
  return (
    <div className="relative">
      <pre className="max-h-80 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-100">
        <code>{value}</code>
      </pre>
      <div className="absolute right-2 top-2">
        <CopyButton value={value} />
      </div>
    </div>
  );
}

function StepRenderer({ step }: { step: RemediationStep }) {
  switch (step.kind) {
    case "admin-path":
      return (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            Shopify Admin
          </p>
          <p className="font-mono text-xs text-zinc-800">{step.path}</p>
          <p className="mt-2 text-xs font-medium text-zinc-900">
            Setting: {step.setting}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600">
            {step.instructions}
          </p>
        </div>
      );

    case "theme-file-create":
      return (
        <div>
          <p className="mb-2 text-xs font-medium text-zinc-800">
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
              Create
            </span>{" "}
            <code className="text-zinc-900">{step.file}</code>
          </p>
          <CodeBlock value={step.content} />
        </div>
      );

    case "theme-file-append":
      return (
        <div>
          <p className="mb-2 text-xs font-medium text-zinc-800">
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
              Append to {step.location}
            </span>{" "}
            <code className="text-zinc-900">{step.file}</code>
          </p>
          <CodeBlock value={step.snippet} />
        </div>
      );

    case "theme-file-edit":
      return (
        <div>
          <p className="mb-2 text-xs font-medium text-zinc-800">
            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-700">
              Edit
            </span>{" "}
            <code className="text-zinc-900">{step.file}</code>
          </p>
          <p className="mb-1 text-[11px] text-zinc-500">Reason: {step.reason}</p>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <div>
              <p className="mb-1 text-[10px] font-semibold uppercase text-zinc-500">
                Find
              </p>
              <CodeBlock value={step.find} />
            </div>
            <div>
              <p className="mb-1 text-[10px] font-semibold uppercase text-zinc-500">
                Replace with
              </p>
              <CodeBlock value={step.replace} />
            </div>
          </div>
        </div>
      );

    case "app-install":
      return (
        <div className="rounded-lg border border-zinc-200 bg-white p-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Install a Shopify App
              </p>
              <p className="mt-0.5 text-sm font-semibold text-zinc-900">
                {step.appName}
              </p>
            </div>
            <a
              href={step.appStoreUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800"
            >
              Open App Store →
            </a>
          </div>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs leading-relaxed text-zinc-700">
            {step.configSteps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      );

    case "plugin-install":
      return (
        <div className="rounded-lg border border-zinc-200 bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            Install a WordPress plugin
          </p>
          <p className="mt-0.5 text-sm font-semibold text-zinc-900">
            {step.pluginName} <span className="text-zinc-400">({step.pluginSlug})</span>
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-relaxed text-zinc-700">
            {step.configSteps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      );

    case "product-bulk-refresh":
      return (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            Bulk product refresh
          </p>
          <p className="mt-1 text-sm text-zinc-800">
            Update the <strong>top {step.count} products</strong> by{" "}
            {step.strategy === "top-N-by-sales" ? "sales volume" : "staleness"}.
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Fields: {step.refreshFields.join(", ")}
          </p>
          <p className="mt-2 border-l-2 border-zinc-300 pl-3 text-xs italic text-zinc-600">
            {step.brief}
          </p>
        </div>
      );

    case "content-edit":
      return (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            Content editing brief
          </p>
          <p className="mt-2 text-xs leading-relaxed text-zinc-700">{step.brief}</p>
          {step.targetUrls.length > 0 && (
            <div className="mt-2">
              <p className="mb-1 text-[10px] font-semibold uppercase text-zinc-500">
                Target URLs
              </p>
              <ul className="space-y-0.5 font-mono text-[11px] text-zinc-700">
                {step.targetUrls.slice(0, 10).map((u) => (
                  <li key={u}>{u}</li>
                ))}
                {step.targetUrls.length > 10 && (
                  <li className="text-zinc-400">
                    …+{step.targetUrls.length - 10} more
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      );
  }
  return null;
}

const SEVERITY_BG: Record<string, string> = {
  P0: "bg-red-600 text-white",
  P1: "bg-amber-500 text-white",
  P2: "bg-zinc-400 text-white",
};

const EFFORT_LABEL: Record<string, string> = {
  S: "Small",
  M: "Medium",
  L: "Large",
};

const IMPACT_COLOR: Record<string, string> = {
  high: "bg-emerald-50 text-emerald-700 border-emerald-200",
  medium: "bg-amber-50 text-amber-700 border-amber-200",
  low: "bg-zinc-50 text-zinc-600 border-zinc-200",
};

export function RecommendationCard({
  recommendation: rec,
  defaultExpanded = false,
}: Props) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [showAlt, setShowAlt] = useState(false);

  const isStrategy = rec.remediation.kind === "strategy-only";
  const isManual = rec.remediation.kind === "manual";
  // Both platform-native (shopify-*) and manual-copy-paste recs show the
  // "How to fix" expandable. Only pure strategy recs hide it.
  const canExecute = !isStrategy;

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white">
      {/* Header */}
      <div className="flex items-start gap-3 p-4">
        <span
          className={[
            "shrink-0 rounded-md px-2 py-1 font-mono text-[10px] font-bold",
            SEVERITY_BG[rec.severity] ?? SEVERITY_BG.P2,
          ].join(" ")}
        >
          {rec.severity}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-900">{rec.title}</h3>
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
              {rec.category}
            </span>
            <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
              Effort: {EFFORT_LABEL[rec.remediation.effort]}
            </span>
            <span
              className={[
                "rounded border px-1.5 py-0.5 text-[10px] font-medium",
                IMPACT_COLOR[rec.remediation.impact] ?? IMPACT_COLOR.low,
              ].join(" ")}
            >
              Impact: {rec.remediation.impact}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-zinc-600">
            {rec.action}
          </p>
          {rec.evidence && (
            <p className="mt-1 text-xs text-zinc-400">
              <span className="font-semibold">Evidence:</span> {rec.evidence}
            </p>
          )}
        </div>
      </div>

      {/* Strategy-only: amber banner, no how-to */}
      {isStrategy && (
        <div className="border-t border-amber-100 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <span className="font-semibold">Requires human judgment.</span>{" "}
          This one can't be auto-applied — see the brief above for direction.
        </div>
      )}

      {/* Manual-fix info banner — shown above the How to fix expansion.
          Signals to the user that this platform needs copy-paste, not
          auto-apply. */}
      {isManual && (
        <div className="border-t border-blue-100 bg-blue-50 px-4 py-2 text-xs text-blue-800">
          <span className="font-semibold">Manual fix:</span> your platform
          isn't Shopify, so this can't be auto-applied. The snippet + steps
          below are ready to copy-paste.
        </div>
      )}

      {/* Executable: How to fix section */}
      {canExecute && (
        <div className="border-t border-zinc-100">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-zinc-50"
          >
            <span className="text-xs font-semibold text-zinc-800">
              How to fix {expanded ? "▾" : "▸"}
            </span>
            <span className="text-[11px] text-zinc-500">
              {rec.remediation.steps.length} step
              {rec.remediation.steps.length !== 1 ? "s" : ""}
            </span>
          </button>

          {expanded && (
            <div className="space-y-3 border-t border-zinc-100 bg-zinc-50/50 px-4 py-4">
              {rec.remediation.steps.map((step, i) => (
                <div key={i} className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                    Step {i + 1}
                  </p>
                  <StepRenderer step={step} />
                </div>
              ))}

              <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                  How to verify
                </p>
                <p className="mt-1 text-xs text-blue-900">
                  {rec.remediation.verify.signal}
                </p>
              </div>

              {rec.remediation.alternatives &&
                rec.remediation.alternatives.length > 0 && (
                  <div className="border-t border-zinc-200 pt-3">
                    <button
                      type="button"
                      onClick={() => setShowAlt((s) => !s)}
                      className="text-xs font-semibold text-zinc-700 hover:text-zinc-900"
                    >
                      {showAlt ? "− Hide alternative" : "+ Or try this instead"}
                    </button>
                    {showAlt && (
                      <div className="mt-3 space-y-3 border-l-2 border-zinc-200 pl-3">
                        {rec.remediation.alternatives.map((alt, i) => (
                          <div key={i}>
                            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                              Alternative ({alt.kind})
                            </p>
                            <div className="space-y-2">
                              {alt.steps.map((step, j) => (
                                <StepRenderer step={step} key={j} />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
