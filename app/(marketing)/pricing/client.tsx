"use client";

import { useRouter } from "next/navigation";
import { BRAND_UNLOCK_AMOUNT_USD } from "@/lib/stripe-plans";

const ink = "#0a0a0a";
const muted = "#737373";
const line = "#e7e5e4";
const violet = "#d97757";
const violetSoft = "#fbeee5";
const paper = "#fafaf9";

const FREE_FEATURES: { t: string; sub?: string }[] = [
  { t: "Track visibility for up to 5 prompts across 3 LLMs (ChatGPT, Perplexity, Gemini)" },
  { t: "Track up to 3 competitors" },
  { t: "In-depth analysis for up to 3 prompts" },
  { t: "Partial preview of the AEO report" },
];

const UNLOCKED_FEATURES: { t: string; sub?: string }[] = [
  { t: "Track visibility for up to 40 prompts across 3 LLMs (ChatGPT, Perplexity, Gemini)" },
  { t: "Track up to 5 competitors" },
  { t: "In-depth analysis for up to 40 prompts" },
  { t: "Full preview of the AEO report" },
  { t: "Sentiment tracking" },
  { t: "Citation tracking" },
  { t: "Export report to PDF" },
];

export function PricingClient({ isSignedIn }: { isSignedIn: boolean }) {
  const router = useRouter();

  function handleGetStarted() {
    router.push(isSignedIn ? "/dashboard/billing" : "/sign-in");
  }

  return (
    <div className="mt-4">
      <div
        className="mb-10 rounded-2xl border overflow-hidden"
        style={{ borderColor: line, backgroundColor: paper }}
      >
        <div className="grid grid-cols-1 md:grid-cols-3">
          {[
            {
              n: "01",
              t: "Add a brand, get a free taster",
              d: "On your first 3 brands we run 5 prompts across ChatGPT, Perplexity, and Gemini so you can see results before paying.",
            },
            {
              n: "02",
              t: `Unlock for $${BRAND_UNLOCK_AMOUNT_USD}/brand`,
              d: "Pay once and unlock full access for that brand.",
            },
            {
              n: "03",
              t: "Brand 4+ pays upfront",
              d: `After your first 3 brands, each new brand is $${BRAND_UNLOCK_AMOUNT_USD} upfront for full 40-prompt analysis.`,
            },
          ].map((s, i) => (
            <div
              key={s.n}
              className="p-6 md:p-7"
              style={{
                borderRight: i < 2 ? `1px solid ${line}` : "none",
                borderBottom: i < 2 ? `1px solid ${line}` : "none",
              }}
            >
              <span
                className="font-mono text-[11px] uppercase tracking-[0.18em]"
                style={{ color: violet, fontWeight: 600 }}
              >
                Step {s.n}
              </span>
              <p
                className="mt-2 text-[16px]"
                style={{ color: ink, fontWeight: 600, letterSpacing: "-0.01em" }}
              >
                {s.t}
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: muted }}>
                {s.d}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 max-w-[920px] mx-auto">
        <PricingCard
          title="Free taster (For up to 3 brands)"
          subtitle="Get a taste of the tool for the first 3 brands that you add"
          price="$0"
          priceSuffix="(No card needed.)"
          features={FREE_FEATURES}
          ctaLabel={isSignedIn ? "Open dashboard" : "Get started - free"}
          ctaSecondary="No credit card required"
          ctaStyle="ghost"
          onCta={handleGetStarted}
        />

        <PricingCard
          title="Brand unlock"
          subtitle="Pay once for lifetime access for that brand"
          price={`$${BRAND_UNLOCK_AMOUNT_USD}`}
          priceSuffix="/brand"
          features={UNLOCKED_FEATURES}
          ctaLabel={isSignedIn ? "Choose a brand to unlock" : "Start free, unlock later"}
          ctaSecondary={isSignedIn ? "Charged once. No subscriptions." : "Create your account, then unlock from the dashboard."}
          ctaStyle="violet"
          featured
          badge="Most popular"
          onCta={handleGetStarted}
        />
      </div>

      <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <p
            className="text-[11px] uppercase tracking-[0.22em] mb-3"
            style={{ color: violet, fontWeight: 600 }}
          >
            Common questions
          </p>
          <h3
            className="leading-tight"
            style={{
              fontSize: "1.6rem",
              fontWeight: 600,
              letterSpacing: "-0.025em",
              color: ink,
            }}
          >
            Buying decisions, made plain.
          </h3>
        </div>
        <div className="md:col-span-2 space-y-6">
          {[
            {
              q: "What exactly is in the free taster?",
              a: "On each of your first 3 brands we run 5 prompts and show a partial preview so you can evaluate quality before paying.",
            },
            {
              q: "What unlocks after I pay $29?",
              a: "You get full 40-prompt analysis, deeper insights, sentiment, citations, competitor tracking, and PDF export for that brand.",
            },
            {
              q: "Is this a subscription?",
              a: "No. Every charge is a one-time unlock tied to a specific brand.",
            },
          ].map((f) => (
            <div key={f.q}>
              <p className="text-[15px]" style={{ color: ink, fontWeight: 600 }}>
                {f.q}
              </p>
              <p className="mt-2 text-[14px] leading-[1.65]" style={{ color: muted }}>
                {f.a}
              </p>
            </div>
          ))}
        </div>
      </div>

      <p className="mt-14 text-center text-[12px]" style={{ color: muted }}>
        Prices in USD. Each unlock is a one-time charge.
      </p>
    </div>
  );
}

function PricingCard({
  title,
  subtitle,
  price,
  priceSuffix,
  features,
  ctaLabel,
  ctaSecondary,
  ctaStyle,
  onCta,
  featured = false,
  badge,
}: {
  title: string;
  subtitle: string;
  price: string;
  priceSuffix: string;
  features: { t: string; sub?: string }[];
  ctaLabel: string;
  ctaSecondary?: string;
  ctaStyle: "violet" | "ghost";
  onCta: () => void;
  featured?: boolean;
  badge?: string;
}) {
  return (
    <div
      className="relative flex flex-col rounded-2xl p-7 md:p-8 transition-all"
      style={{
        backgroundColor: featured ? ink : "#fff",
        color: featured ? "#fff" : ink,
        border: featured ? "1px solid transparent" : `1px solid ${line}`,
        boxShadow: featured
          ? "0 1px 0 rgba(255,255,255,0.06) inset, 0 24px 60px -20px rgba(217,119,87,0.45)"
          : "0 1px 1px rgba(0,0,0,0.02)",
      }}
    >
      {featured && badge && (
        <div
          className="absolute -top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full px-3 h-6 text-[10.5px] font-semibold tracking-[0.18em] uppercase"
          style={{
            backgroundColor: violet,
            color: "#fff",
            boxShadow: "0 8px 24px -8px rgba(217,119,87,0.6)",
          }}
        >
          <span className="inline-block h-1 w-1 rounded-full bg-white" />
          {badge}
        </div>
      )}

      <h3
        className="text-[18px]"
        style={{
          color: featured ? "#fff" : ink,
          fontWeight: 600,
          letterSpacing: "-0.01em",
        }}
      >
        {title}
      </h3>
      <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: featured ? "rgba(255,255,255,0.62)" : muted }}>
        {subtitle}
      </p>

      <div className="mt-6 flex items-baseline gap-2">
        <span
          className="leading-none"
          style={{
            fontSize: "44px",
            fontWeight: 600,
            letterSpacing: "-0.04em",
            color: featured ? "#fff" : ink,
          }}
        >
          {price}
        </span>
        <span className="text-[13px]" style={{ color: featured ? "rgba(255,255,255,0.55)" : muted }}>
          {priceSuffix}
        </span>
      </div>

      <ul className="mt-7 flex-1 space-y-3.5">
        {features.map((f) => (
          <li key={f.t} className="flex items-start gap-3">
            <CheckMark featured={featured} />
            <div>
              <p
                className="text-[13.5px] leading-snug"
                style={{
                  color: featured ? "#fff" : ink,
                  fontWeight: 500,
                }}
              >
                {f.t}
              </p>
              {f.sub && (
                <p className="text-[12.5px] leading-snug mt-0.5" style={{ color: featured ? "rgba(255,255,255,0.55)" : muted }}>
                  {f.sub}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-9">
        {ctaStyle === "violet" || featured ? (
          <button
            onClick={onCta}
            className="flex w-full items-center justify-center h-11 rounded-[10px] text-[14px] font-medium text-white transition-all hover:opacity-95 active:scale-[0.99]"
            style={{
              background: `linear-gradient(180deg, ${violet} 0%, #b85f3f 100%)`,
              boxShadow:
                "0 1px 0 rgba(255,255,255,0.25) inset, 0 8px 24px -8px rgba(217,119,87,0.55)",
            }}
          >
            {ctaLabel}
            <svg width="14" height="14" viewBox="0 0 12 12" fill="none" className="ml-2">
              <path d="M3 6h6m0 0L6 3m3 3L6 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ) : (
          <button
            onClick={onCta}
            className="flex w-full items-center justify-center h-11 rounded-[10px] text-[14px] font-medium border bg-white hover:bg-neutral-50 transition-colors"
            style={{ borderColor: line, color: ink }}
          >
            {ctaLabel}
          </button>
        )}
        {ctaSecondary && (
          <p className="mt-3 text-center text-[12px]" style={{ color: featured ? "rgba(255,255,255,0.5)" : muted }}>
            {ctaSecondary}
          </p>
        )}
      </div>
    </div>
  );
}

function CheckMark({ featured }: { featured: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="mt-0.5 shrink-0">
      <circle cx="8" cy="8" r="8" fill={featured ? "rgba(217,119,87,0.25)" : violetSoft} />
      <path d="M5 8.2L7 10.2L11 6.2" stroke={featured ? "#fbcbb4" : violet} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
