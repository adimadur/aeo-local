"use client";

import { useBrandLimits } from "@/components/brand-limits-context";
import { UnlockBrandButton } from "@/components/unlock-brand-button";
import type { BrandLimits } from "@/lib/brand-access";

const FEATURE_MAP: Record<string, keyof BrandLimits> = {
  insights: "showInsightsPage",
  sentiment: "showSentimentBreakdown",
  citations: "showCitationDetails",
};

const FEATURE_LABELS: Record<string, string> = {
  insights: "Answer Engine Insights",
  sentiment: "Sentiment Analysis",
  citations: "Citation Analytics",
};

/* Dummy placeholder content per feature */
function InsightsPlaceholder() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { name: "CHATGPT", score: 72, mentions: 14, citations: 28, avg: 72 },
          { name: "GEMINI", score: 58, mentions: 10, citations: 15, avg: 58 },
          { name: "PERPLEXITY", score: 65, mentions: 12, citations: 22, avg: 65 },
        ].map((p) => (
          <div key={p.name} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">{p.name}</p>
            <div className="mt-2">
              <span className="font-mono text-4xl font-bold tabular-nums text-zinc-900">{p.score}</span>
              <span className="ml-1 text-sm text-zinc-400">/ 100</span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">Latest score</p>
            <div className="mt-4 flex items-center gap-4 border-t border-zinc-100 pt-4">
              <div><p className="font-mono text-sm font-bold text-zinc-800">{p.mentions}</p><p className="text-[10px] text-zinc-400">Mentions</p></div>
              <div><p className="font-mono text-sm font-bold text-zinc-800">{p.citations}</p><p className="text-[10px] text-zinc-400">Citations</p></div>
              <div><p className="font-mono text-sm font-bold text-zinc-800">{p.avg}</p><p className="text-[10px] text-zinc-400">Avg score</p></div>
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <p className="text-sm font-semibold text-zinc-700 mb-4">Average Score by Provider</p>
        <div className="flex items-end gap-12 justify-center h-[180px] pb-6">
          {[{ name: "ChatGPT", h: 72 }, { name: "Gemini", h: 58 }, { name: "Perplexity", h: 65 }].map((b) => (
            <div key={b.name} className="flex flex-col items-center gap-2">
              <div className="w-16 rounded-t bg-zinc-900" style={{ height: `${b.h * 1.8}px` }} />
              <span className="text-xs text-zinc-500">{b.name}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SentimentPlaceholder() {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <p className="text-sm font-semibold text-zinc-700 mb-4">Sentiment Over Time</p>
        <div className="h-[200px] flex items-center justify-center">
          <div className="w-full h-full bg-gradient-to-t from-zinc-50 to-white rounded-xl flex items-end px-8 pb-4 gap-2">
            {[40, 55, 48, 62, 70, 65, 75, 80, 72, 85].map((h, i) => (
              <div key={i} className="flex-1 bg-zinc-200 rounded-t" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
      </div>
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <p className="text-sm font-semibold text-zinc-700 mb-4">Sentiment by Provider</p>
        <div className="space-y-4">
          {["ChatGPT", "Gemini", "Perplexity"].map((p) => (
            <div key={p} className="flex items-center gap-3">
              <span className="text-xs text-zinc-500 w-20">{p}</span>
              <div className="flex-1 flex h-5 rounded overflow-hidden">
                <div className="bg-zinc-800" style={{ width: "55%" }} />
                <div className="bg-zinc-300" style={{ width: "30%" }} />
                <div className="bg-zinc-500" style={{ width: "15%" }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CitationsPlaceholder() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[{ label: "Total Citations", val: "156" }, { label: "Your Citations", val: "42" }, { label: "Citation Rate", val: "27%" }].map((s) => (
          <div key={s.label} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">{s.label}</p>
            <p className="font-mono text-3xl font-bold text-zinc-900 mt-2">{s.val}</p>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <p className="text-sm font-semibold text-zinc-700 mb-4">Top Cited Domains</p>
        <div className="space-y-2">
          {["yoursite.com", "competitor-a.com", "wikipedia.org", "reddit.com", "competitor-b.com"].map((d, i) => (
            <div key={d} className="flex items-center gap-3 py-2 border-b border-zinc-50">
              <span className="font-mono text-[11px] text-zinc-400 w-4">{i + 1}</span>
              <span className="text-sm text-zinc-700 flex-1">{d}</span>
              <div className="w-24 h-2 bg-zinc-100 rounded-full">
                <div className="h-2 bg-zinc-900 rounded-full" style={{ width: `${90 - i * 15}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function GenericPlaceholder() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="h-2.5 w-16 rounded bg-zinc-100 mb-3" />
            <div className="h-8 w-20 rounded bg-zinc-200 mb-1" />
            <div className="h-2.5 w-20 rounded bg-zinc-100" />
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="h-4 w-40 rounded bg-zinc-200 mb-4" />
        <div className="h-[200px] rounded-xl bg-zinc-50" />
      </div>
    </div>
  );
}

const PLACEHOLDER_MAP: Record<string, () => React.ReactNode> = {
  insights: InsightsPlaceholder,
  sentiment: SentimentPlaceholder,
  citations: CitationsPlaceholder,
};

/**
 * Gates content behind a brand unlock. Reads access from <BrandLimitsProvider>.
 */
export function PlanGatedContent({
  feature,
  children,
}: {
  feature: string;
  children: React.ReactNode;
}) {
  const { limits, brandId } = useBrandLimits();
  const limitKey = FEATURE_MAP[feature];
  const allowed = limitKey ? Boolean(limits[limitKey]) : true;

  if (allowed) return <>{children}</>;

  const Placeholder = PLACEHOLDER_MAP[feature] ?? GenericPlaceholder;

  return (
    <div className="relative">
      <div className="select-none pointer-events-none">
        <Placeholder />
      </div>
      <div className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-md rounded-2xl">
        <div className="flex flex-col items-center gap-3 text-center px-6 py-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100">
            <svg className="h-6 w-6 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <div>
            <p className="text-base font-semibold text-zinc-900">
              {FEATURE_LABELS[feature] ?? feature}
            </p>
            <p className="text-sm text-zinc-500 mt-1 max-w-sm">
              Unlock this brand to view full analytics and download reports.
            </p>
          </div>
          {brandId && <UnlockBrandButton brandId={brandId} />}
        </div>
      </div>
    </div>
  );
}
