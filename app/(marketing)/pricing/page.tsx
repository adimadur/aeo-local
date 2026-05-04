import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { PricingClient } from "./client";

export const metadata = {
  title: "Pricing — codepup.ai",
  description:
    "Pay once per brand. Free preview, full report on demand — across ChatGPT, Gemini and Perplexity.",
};

const ink = "#0a0a0a";
const muted = "#737373";
const line = "#e7e5e4";
const violet = "#d97757";

const serif = '"Instrument Serif", "Times New Roman", serif';

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ canceled?: string }>;
}) {
  const { userId } = await auth();
  const { canceled } = await searchParams;

  return (
    <main
      className="min-h-screen"
      style={{
        fontFamily: '"DM Sans", system-ui, sans-serif',
        backgroundColor: "#fff",
        color: ink,
      }}
    >
      {/* Nav */}
      <nav
        className="sticky top-0 z-50 backdrop-blur-md border-b"
        style={{ backgroundColor: "rgba(255,255,255,0.78)", borderColor: line }}
      >
        <div className="mx-auto flex h-[60px] w-full max-w-[1180px] items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2">
            <div className="relative h-7 w-7">
              <div
                className="absolute inset-0 rounded-[7px]"
                style={{ backgroundColor: ink }}
              />
              <div
                className="absolute inset-[5px] rounded-[3px]"
                style={{ backgroundColor: violet }}
              />
            </div>
            <span
              className="text-[15px] tracking-tight"
              style={{ color: ink, fontWeight: 600, letterSpacing: "-0.02em" }}
            >
              codepup<span style={{ color: violet }}>.</span>ai
            </span>
          </Link>

          <div className="flex items-center gap-2">
            {userId ? (
              <Link
                href="/dashboard/billing"
                className="inline-flex items-center h-8 px-3.5 rounded-[7px] text-[13.5px] font-medium text-white transition-all hover:opacity-90"
                style={{
                  background: `linear-gradient(180deg, ${violet} 0%, #b85f3f 100%)`,
                  boxShadow:
                    "0 1px 0 rgba(255,255,255,0.2) inset, 0 1px 2px rgba(217,119,87,0.4)",
                }}
              >
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/sign-in"
                  className="hidden sm:inline-flex items-center px-3 h-8 text-[13.5px] text-neutral-700 hover:text-neutral-900 transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  href="/sign-up"
                  className="inline-flex items-center h-8 px-3.5 rounded-[7px] text-[13.5px] font-medium text-white transition-all hover:opacity-90"
                  style={{
                    background: `linear-gradient(180deg, ${violet} 0%, #b85f3f 100%)`,
                    boxShadow:
                      "0 1px 0 rgba(255,255,255,0.2) inset, 0 1px 2px rgba(217,119,87,0.4)",
                  }}
                >
                  Start free
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="relative overflow-hidden pt-20 pb-10 md:pt-28 md:pb-14">
        <div
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-[-200px] h-[520px] w-[1000px]"
          style={{
            background:
              "radial-gradient(closest-side, rgba(217,119,87,0.16), rgba(217,119,87,0.03) 55%, transparent 75%)",
          }}
        />
        <div className="relative mx-auto w-full max-w-[1180px] px-6">
          <div className="mx-auto max-w-[820px] text-center">
            <p
              className="mb-5 text-[11px] uppercase tracking-[0.22em]"
              style={{ color: violet, fontWeight: 600 }}
            >
              Pricing · pay per brand
            </p>
            <h1
              style={{
                fontSize: "clamp(2.6rem, 6vw, 5rem)",
                lineHeight: 0.96,
                letterSpacing: "-0.045em",
                fontWeight: 600,
                color: ink,
              }}
            >
              Free to{" "}
              <span
                style={{
                  fontFamily: serif,
                  fontStyle: "italic",
                  fontWeight: 400,
                  color: violet,
                  letterSpacing: "-0.02em",
                }}
              >
                explore
              </span>
              .
              <br />
              Pay only when it{" "}
              <span
                style={{
                  fontFamily: serif,
                  fontStyle: "italic",
                  fontWeight: 400,
                  color: violet,
                  letterSpacing: "-0.02em",
                }}
              >
                matters
              </span>
              .
            </h1>
            <p
              className="mx-auto mt-7 max-w-[640px] text-[17px] leading-[1.55]"
              style={{ color: muted }}
            >
              Add your first 3 brands free — we run a 5-prompt taster (one per
              category) across OpenAI, Gemini and Perplexity so you can see the
              shape of the data. Pay $29 to run the remaining 35 prompts on the
              same brand and unlock the full downloadable report. No
              subscriptions, ever.
            </p>
          </div>

          {canceled ? (
            <div
              className="mx-auto mt-10 max-w-md rounded-xl border px-5 py-3 text-center text-[13px] font-medium"
              style={{
                borderColor: "#fde68a",
                backgroundColor: "#fffbeb",
                color: "#92400e",
              }}
            >
              Checkout canceled. No charge was made.
            </div>
          ) : null}
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto w-full max-w-[1180px] px-6">
          <PricingClient isSignedIn={Boolean(userId)} />
        </div>
      </section>
    </main>
  );
}
