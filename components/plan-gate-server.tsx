/**
 * Server-side brand-unlock gate.
 *
 * Renders children only if `allowed` is true. Otherwise renders a placeholder
 * shape + an unlock CTA pointing at this brand.
 *
 * Use in server components (page.tsx) so disallowed content is NEVER streamed
 * to the client — not even as blurred HTML.
 */

import { UnlockBrandButton } from "@/components/unlock-brand-button";

interface Props {
  allowed: boolean;
  feature: string;
  brandId: string;
  children: React.ReactNode;
}

const FEATURE_LABELS: Record<string, string> = {
  insights: "Answer Engine Insights",
  sentiment: "Sentiment Analysis",
  citations: "Citation Analytics",
};

export function PlanGateServer({ allowed, feature, brandId, children }: Props) {
  if (allowed) return <>{children}</>;

  return (
    <div className="relative">
      {/* Placeholder shape so the layout doesn't collapse */}
      <div aria-hidden className="pointer-events-none select-none opacity-60">
        <PlaceholderFor feature={feature} />
      </div>

      <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white/70 backdrop-blur-md">
        <div className="flex flex-col items-center gap-3 px-6 py-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100">
            <svg
              className="h-6 w-6 text-zinc-400"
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
          <div>
            <p className="text-base font-semibold text-zinc-900">
              {FEATURE_LABELS[feature] ?? feature}
            </p>
            <p className="mt-1 max-w-sm text-sm text-zinc-500">
              Unlock this brand to view full analytics and download reports.
            </p>
          </div>
          <UnlockBrandButton brandId={brandId} />
        </div>
      </div>
    </div>
  );
}

/**
 * Opaque rectangles that mimic the shape of each page, so the overlay has
 * something behind it and the layout looks correct.
 */
function PlaceholderFor({ feature }: { feature: string }) {
  if (feature === "insights") {
    return (
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[168px] rounded-2xl border border-zinc-200 bg-white"
            />
          ))}
        </div>
        <div className="h-[260px] rounded-2xl border border-zinc-200 bg-white" />
      </div>
    );
  }
  if (feature === "sentiment") {
    return (
      <div className="flex flex-col gap-4">
        <div className="h-[240px] rounded-2xl border border-zinc-200 bg-white" />
        <div className="h-[200px] rounded-2xl border border-zinc-200 bg-white" />
      </div>
    );
  }
  if (feature === "citations") {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[100px] rounded-2xl border border-zinc-200 bg-white"
            />
          ))}
        </div>
        <div className="h-[300px] rounded-2xl border border-zinc-200 bg-white" />
      </div>
    );
  }
  return <div className="h-[300px] rounded-2xl border border-zinc-200 bg-white" />;
}
