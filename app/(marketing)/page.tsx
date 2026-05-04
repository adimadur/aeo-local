"use client";

import Link from "next/link";
import { motion, useInView, useScroll, useTransform } from "framer-motion";
import React, { useRef } from "react";
import { DashboardShowcase } from "./dashboard-showcase";

/* ─────────────────────────────────────────────────────
   Design tokens
   - mono palette + single violet accent
   ───────────────────────────────────────────────────── */
const ink = "#0a0a0a";
const muted = "#737373";
const line = "#e7e5e4";
const paper = "#fafaf9";
const violet = "#d97757";
const violetSoft = "#fbeee5";

/* ─────────────────────────────────────────────────────
   Helpers
   ───────────────────────────────────────────────────── */
function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 24 }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
      transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function Container({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`mx-auto w-full max-w-[1180px] px-6 ${className}`}>
      {children}
    </div>
  );
}

const serif = '"Instrument Serif", "Times New Roman", serif';

/* ═════════════════════════════════════════════════════
   1. Utility / announcement strip
   ═════════════════════════════════════════════════════ */
function UtilityBar() {
  return (
    <div className="border-b" style={{ borderColor: line, backgroundColor: "#fff" }}>
      <Container className="flex items-center justify-between h-9 text-[12px]">
        <div className="flex items-center gap-2 text-neutral-500">
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: violet }}
          />
          <span className="tracking-tight">
            New — MCP server for AI visibility queries.
          </span>
          <a href="/sign-up" className="underline underline-offset-4 decoration-neutral-300 hover:decoration-neutral-700 transition-colors">
            Read the changelog
          </a>
        </div>
        <div className="hidden md:flex items-center gap-5 text-neutral-500">
          <a href="#" className="hover:text-neutral-900 transition-colors">Careers</a>
          <a href="#" className="hover:text-neutral-900 transition-colors">Docs</a>
          <Link href="/sign-in" className="hover:text-neutral-900 transition-colors">Log in</Link>
        </div>
      </Container>
    </div>
  );
}

/* ═════════════════════════════════════════════════════
   2. Sticky nav
   ═════════════════════════════════════════════════════ */
function Navbar() {
  return (
    <nav
      className="sticky top-0 z-50 backdrop-blur-md border-b"
      style={{ backgroundColor: "rgba(255,255,255,0.78)", borderColor: line }}
    >
      <Container className="flex items-center justify-between h-[60px]">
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

        <div className="hidden md:flex items-center gap-7 text-[13.5px] text-neutral-600">
          <a href="#product" className="hover:text-neutral-900 transition-colors">Product</a>
          <a href="#workflow" className="hover:text-neutral-900 transition-colors">Workflow</a>
          <a href="#compare" className="hover:text-neutral-900 transition-colors">Compare</a>
          <Link href="/leaderboard" prefetch={false} className="hover:text-neutral-900 transition-colors">Leaderboard</Link>
          <Link href="/pricing" className="hover:text-neutral-900 transition-colors">Pricing</Link>
          <a href="#" className="hover:text-neutral-900 transition-colors">Customers</a>
        </div>

        <div className="flex items-center gap-2">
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
              boxShadow: "0 1px 0 rgba(255,255,255,0.2) inset, 0 1px 2px rgba(217,119,87,0.4)",
            }}
          >
            Sign up
            <svg width="12" height="12" viewBox="0 0 12 12" className="ml-1.5" fill="none">
              <path d="M3 6h6m0 0L6 3m3 3L6 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>
      </Container>
    </nav>
  );
}

/* ═════════════════════════════════════════════════════
   3. Hero
   ═════════════════════════════════════════════════════ */
function Hero() {
  return (
    <section className="relative overflow-hidden" style={{ backgroundColor: "#fff" }}>
      {/* faint grid for added structure */}
      <div className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-x-0 top-0 h-full opacity-[0.7]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #00000014 1px, transparent 1px), linear-gradient(to bottom, #00000014 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage:
              "radial-gradient(ellipse at center top, black 35%, transparent 78%)",
            WebkitMaskImage:
              "radial-gradient(ellipse at center top, black 35%, transparent 78%)",
          }}
        />
      </div>

      <Container className="relative pt-20 pb-16 md:pt-28 md:pb-24">
        {/* Eyebrow */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="flex justify-center mb-8"
        >
          <a
            href="#"
            className="group inline-flex items-center gap-2 h-7 pl-1 pr-3 rounded-full bg-white border text-[12px] text-neutral-600"
            style={{ borderColor: line }}
          >
            <span
              className="inline-flex items-center h-5 px-2 rounded-full text-[10.5px] font-semibold tracking-wide"
              style={{ backgroundColor: violetSoft, color: violet }}
            >
              NEW
            </span>
            Track citations across ChatGPT, Gemini & Perplexity
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" className="text-neutral-400 group-hover:text-neutral-700 transition-colors">
              <path d="M3 6h6m0 0L6 3m3 3L6 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </motion.div>

        {/* Headline */}
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.05 }}
          className="text-center mx-auto max-w-[920px]"
          style={{
            fontSize: "clamp(2.6rem, 6.5vw, 5.5rem)",
            lineHeight: 0.96,
            letterSpacing: "-0.045em",
            fontWeight: 600,
            color: ink,
          }}
        >
          AI search analytics
          <br />
          for the brands{" "}
          <span
            style={{
              fontFamily: serif,
              fontStyle: "italic",
              fontWeight: 400,
              color: violet,
              letterSpacing: "-0.02em",
            }}
          >
            worth finding
          </span>
          .
        </motion.h1>

        {/* Sub */}
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="text-center mx-auto mt-7 max-w-[600px] text-[17px] leading-[1.55]"
          style={{ color: muted }}
        >
          Measure how ChatGPT, Gemini, Perplexity and Copilot mention, cite and
          recommend you — then act on the gaps before competitors do.
        </motion.p>

        {/* CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          className="mt-9 flex items-center justify-center gap-3 flex-wrap"
        >
          <Link
            href="/sign-up"
            className="inline-flex items-center h-11 px-5 rounded-[10px] text-[14.5px] font-medium text-white"
            style={{
              background: `linear-gradient(180deg, ${violet} 0%, #b85f3f 100%)`,
              boxShadow:
                "0 1px 0 rgba(255,255,255,0.25) inset, 0 8px 24px -8px rgba(217,119,87,0.55), 0 2px 4px rgba(0,0,0,0.06)",
            }}
          >
            Start free trial
            <svg width="14" height="14" viewBox="0 0 12 12" fill="none" className="ml-2">
              <path d="M3 6h6m0 0L6 3m3 3L6 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <Link
            href="/sign-up"
            className="inline-flex items-center h-11 px-5 rounded-[10px] text-[14.5px] font-medium border bg-white hover:bg-neutral-50 transition-colors"
            style={{ borderColor: line, color: ink }}
          >
            Sign up
          </Link>
        </motion.div>

        {/* Hero product card */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative mt-16 md:mt-20"
        >
          {/* <DashboardCard /> */}
        </motion.div>
      </Container>
    </section>
  );
}

/* Hero dashboard card — minimal mono dashboard mock */
function DashboardCard() {
  const bars = [38, 44, 41, 52, 49, 58, 55, 63, 60, 68, 72, 78, 75, 82];
  return (
    <div
      className="relative mx-auto rounded-2xl border bg-white overflow-hidden"
      style={{
        borderColor: line,
        boxShadow:
          "0 1px 1px rgba(0,0,0,0.04), 0 8px 24px -10px rgba(0,0,0,0.10), 0 30px 80px -30px rgba(217,119,87,0.25)",
      }}
    >
      {/* window chrome */}
      <div
        className="flex items-center gap-3 px-4 h-10 border-b"
        style={{ borderColor: line, backgroundColor: paper }}
      >
        <div className="flex gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full bg-neutral-300" />
          <div className="w-2.5 h-2.5 rounded-full bg-neutral-300" />
          <div className="w-2.5 h-2.5 rounded-full bg-neutral-300" />
        </div>
        <div className="flex-1 flex justify-center">
          <div
            className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-md text-[11px] text-neutral-500 font-mono"
            style={{ backgroundColor: "#fff", border: `1px solid ${line}` }}
          >
            <svg width="9" height="9" viewBox="0 0 12 12" fill="none">
              <path d="M5 3L8 6L5 9" stroke="currentColor" strokeWidth="1.5" />
            </svg>
            app.codepup.ai/dashboard
          </div>
        </div>
        <div className="w-12" />
      </div>

      {/* content */}
      <div className="grid grid-cols-12 gap-0">
        {/* Sidebar */}
        <aside
          className="col-span-2 border-r p-3 hidden md:block"
          style={{ borderColor: line, backgroundColor: paper }}
        >
          <div className="space-y-1">
            {[
              { l: "Overview", a: true },
              { l: "Prompts", a: false },
              { l: "Citations", a: false },
              { l: "Competitors", a: false },
              { l: "Reports", a: false },
            ].map((i) => (
              <div
                key={i.l}
                className="flex items-center gap-2 h-7 px-2 rounded-md text-[11.5px]"
                style={{
                  backgroundColor: i.a ? "#fff" : "transparent",
                  color: i.a ? ink : muted,
                  border: i.a ? `1px solid ${line}` : "1px solid transparent",
                  fontWeight: i.a ? 600 : 400,
                }}
              >
                <span
                  className="w-1 h-1 rounded-full"
                  style={{ backgroundColor: i.a ? violet : "#d4d4d4" }}
                />
                {i.l}
              </div>
            ))}
          </div>
          <div className="mt-6">
            <div className="text-[10px] uppercase tracking-[0.14em] text-neutral-400 font-medium mb-2 px-2">
              Brands
            </div>
            {["Acme.co", "Northwind", "Voyager"].map((b, i) => (
              <div key={b} className="flex items-center gap-2 h-7 px-2 text-[11.5px] text-neutral-600">
                <div
                  className="w-3.5 h-3.5 rounded-[3px]"
                  style={{
                    backgroundColor: i === 0 ? violet : i === 1 ? "#1f1f1f" : "#a3a3a3",
                  }}
                />
                {b}
              </div>
            ))}
          </div>
        </aside>

        {/* Main */}
        <main className="col-span-12 md:col-span-10 p-5 md:p-6">
          {/* Header row */}
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-400 font-medium">
                Visibility · last 30 days
              </p>
              <div className="flex items-end gap-3 mt-2">
                <p
                  className="leading-none"
                  style={{ fontSize: "44px", fontWeight: 600, color: ink, letterSpacing: "-0.03em" }}
                >
                  72.4%
                </p>
                <span
                  className="inline-flex items-center gap-1 mb-1 px-1.5 h-5 rounded text-[11px] font-semibold"
                  style={{ backgroundColor: violetSoft, color: violet }}
                >
                  ▲ 5.2%
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {["7d", "30d", "90d", "1y"].map((r) => (
                <div
                  key={r}
                  className="h-7 px-2.5 inline-flex items-center text-[11.5px] rounded-md"
                  style={{
                    backgroundColor: r === "30d" ? ink : "transparent",
                    color: r === "30d" ? "#fff" : muted,
                    border: r === "30d" ? "none" : `1px solid ${line}`,
                  }}
                >
                  {r}
                </div>
              ))}
            </div>
          </div>

          {/* Chart */}
          <div className="mt-5 relative h-[140px] flex items-end gap-[3px]">
            {bars.map((h, i) => (
              <div key={i} className="flex-1 relative">
                <div
                  className="w-full rounded-t-[2px]"
                  style={{
                    height: `${h}%`,
                    backgroundColor: i >= bars.length - 4 ? violet : "#e7e5e4",
                  }}
                />
              </div>
            ))}
            {/* trendline */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="none" viewBox="0 0 100 100">
              <path
                d="M2,70 Q30,55 50,42 T98,18"
                stroke={violet}
                strokeWidth="1"
                fill="none"
                strokeDasharray="2 2"
                opacity="0.5"
              />
            </svg>
          </div>

          {/* Stat tiles */}
          <div
            className="mt-5 grid grid-cols-2 md:grid-cols-4 border-t"
            style={{ borderColor: line }}
          >
            {[
              { l: "Mentions", v: "1,284", d: "+12%" },
              { l: "Citations", v: "342", d: "+8%" },
              { l: "Sentiment", v: "84%", d: "+3%" },
              { l: "Avg. rank", v: "#3", d: "▲ 2" },
            ].map((s, i) => (
              <div
                key={s.l}
                className="py-4 pr-4"
                style={{
                  borderRight: i < 3 ? `1px solid ${line}` : "none",
                  paddingLeft: i === 0 ? 0 : "16px",
                }}
              >
                <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-400 font-medium">{s.l}</p>
                <p
                  className="mt-1.5"
                  style={{ fontSize: "20px", fontWeight: 600, color: ink, letterSpacing: "-0.02em" }}
                >
                  {s.v}
                </p>
                <p className="text-[11px] mt-0.5" style={{ color: violet, fontWeight: 500 }}>
                  {s.d}
                </p>
              </div>
            ))}
          </div>
        </main>
      </div>

      {/* floating annotation */}
      <div
        className="hidden md:flex absolute -right-4 top-[42%] items-center gap-2 px-2.5 h-8 rounded-full text-[11.5px] font-medium bg-white shadow-lg"
        style={{ border: `1px solid ${line}`, color: ink }}
      >
        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: violet }} />
        ChatGPT mentions ↑ 32 this week
      </div>
    </div>
  );
}

/* ═════════════════════════════════════════════════════
   4. Logo bar / trust strip
   ═════════════════════════════════════════════════════ */
function LogoStrip() {
  const logos = ["ATTIO", "LINEAR", "VERCEL", "NORTHWIND", "FRAMEWORK", "AMSIVE", "ACME"];
  return (
    <section className="py-14 border-y" style={{ borderColor: line, backgroundColor: paper }}>
      <Container>
        <p
          className="text-center text-[11px] uppercase tracking-[0.22em] mb-7"
          style={{ color: muted, fontWeight: 500 }}
        >
          Trusted by 2,000+ marketing teams · brands & agencies
        </p>
        <div className="flex flex-wrap items-center justify-center gap-x-12 gap-y-6">
          {logos.map((l) => (
            <span
              key={l}
              className="text-[15px] tracking-[0.2em] text-neutral-400 hover:text-neutral-700 transition-colors"
              style={{ fontWeight: 600, fontFamily: '"DM Sans", sans-serif' }}
            >
              {l}
            </span>
          ))}
        </div>
      </Container>
    </section>
  );
}

/* ═════════════════════════════════════════════════════
   5. Manifesto / problem
   ═════════════════════════════════════════════════════ */
function Manifesto() {
  return (
    <section className="py-24 md:py-32 relative">
      <Container>
        <div className="grid grid-cols-12 gap-8">
          <div className="col-span-12 md:col-span-3">
            <Reveal>
              <p
                className="text-[11px] uppercase tracking-[0.22em] sticky top-24"
                style={{ color: violet, fontWeight: 600 }}
              >
                01 — The shift
              </p>
            </Reveal>
          </div>
          <div className="col-span-12 md:col-span-9 max-w-[820px]">
            <Reveal>
              <h2
                className="leading-[1.05]"
                style={{
                  fontSize: "clamp(1.9rem, 3.2vw, 2.9rem)",
                  letterSpacing: "-0.035em",
                  color: ink,
                  fontWeight: 500,
                }}
              >
                Search is being{" "}
                <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400 }}>
                  rewritten
                </span>
                . Every day, millions of buyers ask AI for recommendations
                instead of typing keywords into Google. The brands that surface
                in those answers win the decade. The rest disappear.
              </h2>
            </Reveal>
            <Reveal delay={0.15}>
              <p
                className="mt-8 text-[17px] leading-[1.65] max-w-[640px]"
                style={{ color: muted }}
              >
                Yet most teams have no idea how they show up across ChatGPT,
                Gemini, Perplexity or Copilot. Are you cited? Recommended? Or
                quietly invisible? codepup.ai turns that black box into a
                dashboard you can act on.
              </p>
            </Reveal>
          </div>
        </div>
      </Container>
    </section>
  );
}

/* ═════════════════════════════════════════════════════
   6. Feature grid — bento-ish, mono
   ═════════════════════════════════════════════════════ */
function Features() {
  return (
    <section id="product" className="pb-20">
      <Container>
        <Reveal className="mb-12 max-w-[760px]">
          <p
            className="text-[11px] uppercase tracking-[0.22em] mb-3"
            style={{ color: violet, fontWeight: 600 }}
          >
            02 — The platform
          </p>
          <h2
            className="leading-[1.02]"
            style={{
              fontSize: "clamp(2rem, 4vw, 3.4rem)",
              letterSpacing: "-0.04em",
              color: ink,
              fontWeight: 600,
            }}
          >
            One workspace for the{" "}
            <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400 }}>
              entire
            </span>{" "}
            AI visibility loop.
          </h2>
        </Reveal>

        <div className="grid grid-cols-12 gap-4">
          {/* Big feature: prompts */}
          <div
            className="col-span-12 md:col-span-7 rounded-2xl border overflow-hidden bg-white"
            style={{ borderColor: line }}
          >
            <div className="p-7 md:p-9">
              <FeatureLabel index="A" title="Prompts" />
              <h3
                className="mt-3 leading-tight"
                style={{ fontSize: "1.5rem", letterSpacing: "-0.02em", color: ink, fontWeight: 600 }}
              >
                Track the prompts your buyers actually ask.
              </h3>
              <p className="mt-3 text-[14.5px] leading-relaxed max-w-[420px]" style={{ color: muted }}>
                Import keyword sets, generate prompt variants automatically, and
                watch how AI engines respond — across models and weeks.
              </p>
            </div>
            <div className="px-7 md:px-9 pb-8">
              <PromptListMock />
            </div>
          </div>

          {/* Citations */}
          <div
            className="col-span-12 md:col-span-5 rounded-2xl border overflow-hidden"
            style={{ borderColor: line, backgroundColor: ink, color: "#fff" }}
          >
            <div className="p-7 md:p-9">
              <FeatureLabel index="B" title="Citations" dark />
              <h3
                className="mt-3 leading-tight"
                style={{ fontSize: "1.5rem", letterSpacing: "-0.02em", color: "#fff", fontWeight: 600 }}
              >
                See every source AI links to.
              </h3>
              <p className="mt-3 text-[14.5px] leading-relaxed text-neutral-400 max-w-[360px]">
                Reverse-engineer what content gets cited and why — then ship the
                pages that close the gap.
              </p>
            </div>
            <CitationsMock />
          </div>

          {/* Competitors */}
          <div
            className="col-span-12 md:col-span-5 rounded-2xl border overflow-hidden bg-white"
            style={{ borderColor: line }}
          >
            <div className="p-7 md:p-9">
              <FeatureLabel index="C" title="Competitors" />
              <h3
                className="mt-3 leading-tight"
                style={{ fontSize: "1.5rem", letterSpacing: "-0.02em", color: ink, fontWeight: 600 }}
              >
                Benchmark in real time.
              </h3>
              <p className="mt-3 text-[14.5px] leading-relaxed max-w-[360px]" style={{ color: muted }}>
                Compare share of voice across every model. See exactly where
                you&apos;re winning — and where rivals own the answer.
              </p>
            </div>
            <CompetitorsMock />
          </div>

          {/* Sentiment / Reports */}
          <div
            className="col-span-12 md:col-span-7 rounded-2xl border overflow-hidden bg-white"
            style={{ borderColor: line }}
          >
            <div className="grid grid-cols-2 gap-0 h-full">
              <div className="p-7 md:p-9 border-r" style={{ borderColor: line }}>
                <FeatureLabel index="D" title="Sentiment" />
                <h3
                  className="mt-3 leading-tight"
                  style={{ fontSize: "1.25rem", letterSpacing: "-0.02em", color: ink, fontWeight: 600 }}
                >
                  Tone, framing, and trust signals.
                </h3>
                <SentimentMock />
              </div>
              <div className="p-7 md:p-9">
                <FeatureLabel index="E" title="Reports" />
                <h3
                  className="mt-3 leading-tight"
                  style={{ fontSize: "1.25rem", letterSpacing: "-0.02em", color: ink, fontWeight: 600 }}
                >
                  Boardroom-ready PDFs.
                </h3>
                <ReportMock />
              </div>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

function FeatureLabel({ index, title, dark = false }: { index: string; title: string; dark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className="inline-flex items-center justify-center h-5 w-5 rounded text-[10px] font-mono"
        style={{
          backgroundColor: dark ? "rgba(255,255,255,0.08)" : violetSoft,
          color: dark ? "#fff" : violet,
          fontWeight: 600,
        }}
      >
        {index}
      </div>
      <span
        className="text-[11.5px] uppercase tracking-[0.18em]"
        style={{ color: dark ? "#a3a3a3" : muted, fontWeight: 600 }}
      >
        {title}
      </span>
    </div>
  );
}

function PromptListMock() {
  const prompts = [
    { q: "best CRM for small SaaS teams", v: 92, m: "ChatGPT" },
    { q: "alternatives to monday.com", v: 71, m: "Gemini" },
    { q: "tools that integrate with Linear", v: 58, m: "Perplexity" },
    { q: "open-source notion replacements", v: 44, m: "ChatGPT" },
  ];
  return (
    <div className="rounded-xl border overflow-hidden" style={{ borderColor: line, backgroundColor: paper }}>
      <div className="grid grid-cols-[1fr_80px_80px] gap-3 px-4 h-9 items-center text-[11px] uppercase tracking-[0.14em] border-b" style={{ borderColor: line, color: muted }}>
        <span>Prompt</span>
        <span>Engine</span>
        <span className="text-right">Visibility</span>
      </div>
      {prompts.map((p, i) => (
        <div
          key={p.q}
          className="grid grid-cols-[1fr_80px_80px] gap-3 px-4 h-11 items-center text-[12.5px] border-b last:border-0"
          style={{ borderColor: line, backgroundColor: i % 2 === 0 ? "#fff" : paper }}
        >
          <span className="truncate" style={{ color: ink }}>"{p.q}"</span>
          <span className="text-neutral-500">{p.m}</span>
          <div className="flex items-center justify-end gap-2">
            <div className="w-12 h-1.5 rounded-full" style={{ backgroundColor: line }}>
              <div
                className="h-full rounded-full"
                style={{ width: `${p.v}%`, backgroundColor: p.v > 70 ? violet : "#a3a3a3" }}
              />
            </div>
            <span className="font-mono text-[11.5px]" style={{ color: ink, fontWeight: 500 }}>{p.v}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function CitationsMock() {
  const sources = [
    { d: "g2.com", c: 42, w: 92 },
    { d: "reddit.com", c: 31, w: 68 },
    { d: "yourdomain.com", c: 24, w: 52, you: true },
    { d: "producthunt.com", c: 18, w: 40 },
    { d: "linkedin.com", c: 12, w: 26 },
  ];
  return (
    <div className="px-7 md:px-9 pb-8 space-y-2.5">
      {sources.map((s) => (
        <div key={s.d} className="flex items-center gap-3">
          <span
            className="text-[12.5px] w-[150px] truncate"
            style={{ color: s.you ? "#fff" : "#a3a3a3", fontWeight: s.you ? 600 : 400 }}
          >
            {s.d}{s.you && <span style={{ color: violet }}> ●</span>}
          </span>
          <div className="flex-1 h-1.5 rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.08)" }}>
            <div
              className="h-full rounded-full"
              style={{ width: `${s.w}%`, backgroundColor: s.you ? violet : "#fff" }}
            />
          </div>
          <span className="font-mono text-[11.5px] text-neutral-400 w-6 text-right">{s.c}</span>
        </div>
      ))}
    </div>
  );
}

function CompetitorsMock() {
  const data = [
    { name: "You", score: 78, you: true },
    { name: "Acme", score: 64 },
    { name: "Northwind", score: 51 },
    { name: "Voyager", score: 33 },
  ];
  return (
    <div className="px-7 md:px-9 pb-8">
      <div className="flex items-end gap-3 h-[120px]">
        {data.map((d) => (
          <div key={d.name} className="flex-1 flex flex-col items-center gap-2">
            <span
              className="font-mono text-[11px]"
              style={{ color: d.you ? violet : muted, fontWeight: 600 }}
            >
              {d.score}
            </span>
            <div
              className="w-full rounded-t-[3px]"
              style={{
                height: `${d.score}%`,
                backgroundColor: d.you ? violet : "#e7e5e4",
              }}
            />
            <span
              className="text-[11px]"
              style={{ color: d.you ? ink : muted, fontWeight: d.you ? 600 : 400 }}
            >
              {d.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SentimentMock() {
  return (
    <div className="mt-5">
      <div className="flex items-baseline gap-2">
        <span
          style={{ fontSize: "32px", fontWeight: 600, color: ink, letterSpacing: "-0.03em" }}
        >
          84
        </span>
        <span className="text-[12px] text-neutral-400">/ 100</span>
      </div>
      <div className="mt-3 h-1.5 rounded-full overflow-hidden flex" style={{ backgroundColor: line }}>
        <div className="h-full" style={{ width: "62%", backgroundColor: violet }} />
        <div className="h-full" style={{ width: "22%", backgroundColor: "#a3a3a3" }} />
        <div className="h-full" style={{ width: "16%", backgroundColor: "#e5e5e5" }} />
      </div>
      <div className="flex items-center gap-3 mt-2.5 text-[11px]" style={{ color: muted }}>
        <span className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: violet }} /> Positive
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-neutral-400" /> Neutral
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-neutral-200" /> Negative
        </span>
      </div>
    </div>
  );
}

function ReportMock() {
  return (
    <div className="mt-5">
      <div
        className="rounded-md border overflow-hidden"
        style={{ borderColor: line }}
      >
        <div className="h-2.5" style={{ backgroundColor: violet }} />
        <div className="p-3 bg-white">
          <div className="h-1.5 w-3/4 rounded-full" style={{ backgroundColor: line }} />
          <div className="h-1.5 w-1/2 rounded-full mt-2" style={{ backgroundColor: line }} />
          <div className="grid grid-cols-3 gap-1.5 mt-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-8 rounded" style={{ backgroundColor: paper, border: `1px solid ${line}` }} />
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 text-[12px]" style={{ color: muted }}>
        Auto-generated weekly · branded PDF · CSV / Looker exports
      </p>
    </div>
  );
}

/* ═════════════════════════════════════════════════════
   7. Workflow — sticky scroll
   ═════════════════════════════════════════════════════ */
const workflowSteps = [
  {
    n: "01",
    name: "Connect",
    title: "Add a brand & let codepup map your ecosystem.",
    description:
      "We crawl your site, index competitors, and seed prompt sets from real buyer queries — no manual setup.",
  },
  {
    n: "02",
    name: "Query",
    title: "Run prompts across every major AI engine.",
    description:
      "ChatGPT, Gemini, Perplexity, Copilot — daily refreshes with full response capture and source attribution.",
  },
  {
    n: "03",
    name: "Score",
    title: "Quantify visibility, citations, and sentiment.",
    description:
      "Every response is parsed for mentions, links, and tone — rolled up into a single score you can share.",
  },
  {
    n: "04",
    name: "Act",
    title: "Ship fixes the AI agent will actually cite.",
    description:
      "Get prioritized recommendations on schema, content gaps and citation anchors. Hand them to your team or our agent.",
  },
];

function Workflow() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end end"],
  });
  const activeIndex = useTransform(scrollYProgress, [0, 1], [0, workflowSteps.length - 1]);
  const [active, setActive] = React.useState(0);
  React.useEffect(() => {
    // Only re-render when the rounded step actually changes.
    // Without this guard `setActive` fires on every scroll frame and
    // creates up-scroll jitter via repeated re-renders.
    let last = 0;
    const unsub = activeIndex.on("change", (v) => {
      const next = Math.max(0, Math.min(workflowSteps.length - 1, Math.round(v)));
      if (next !== last) {
        last = next;
        setActive(next);
      }
    });
    return unsub;
  }, [activeIndex]);

  return (
    <section id="workflow" className="py-24 md:py-32" style={{ backgroundColor: paper }}>
      <Container>
        <Reveal className="mb-16 max-w-[760px]">
          <p className="text-[11px] uppercase tracking-[0.22em] mb-3" style={{ color: violet, fontWeight: 600 }}>
            03 — The workflow
          </p>
          <h2
            className="leading-[1.02]"
            style={{
              fontSize: "clamp(2rem, 4vw, 3.4rem)",
              letterSpacing: "-0.04em",
              color: ink,
              fontWeight: 600,
            }}
          >
            From{" "}
            <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400 }}>invisible</span>{" "}
            to indispensable, in four steps.
          </h2>
        </Reveal>

        <div ref={sectionRef} className="grid grid-cols-12 gap-8 relative">
          {/* Sticky left side */}
          <div className="hidden md:block md:col-span-5">
            <div className="sticky top-28">
              <div className="space-y-1">
                {workflowSteps.map((s, i) => {
                  const isActive = i === active;
                  return (
                    <button
                      key={s.n}
                      className="w-full text-left flex items-start gap-4 py-3 transition-opacity duration-300"
                      style={{ opacity: isActive ? 1 : 0.45 }}
                    >
                      <span
                        className="mt-1 font-mono text-[12px] inline-flex items-center justify-center h-6 w-9 rounded transition-colors duration-300"
                        style={{
                          backgroundColor: isActive ? ink : "transparent",
                          color: isActive ? "#fff" : muted,
                          border: isActive ? "1px solid transparent" : `1px solid ${line}`,
                          fontWeight: 600,
                        }}
                      >
                        {s.n}
                      </span>
                      <div className="flex-1">
                        <p
                          className="text-[15px]"
                          style={{ color: ink, fontWeight: 600, letterSpacing: "-0.01em" }}
                        >
                          {s.name}
                        </p>
                        {/* Always rendered — fades in/out without changing layout height */}
                        <p
                          className="text-[13.5px] mt-1 transition-opacity duration-300"
                          style={{
                            color: muted,
                            opacity: isActive ? 1 : 0,
                          }}
                        >
                          {s.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Stacked cards */}
          <div className="col-span-12 md:col-span-7">
            {workflowSteps.map((step, i) => (
              <div
                key={step.n}
                className="h-[78vh] sticky top-24"
                style={{ zIndex: i + 1 }}
              >
                <div
                  className="rounded-2xl border bg-white p-7 md:p-10 h-[78vh] overflow-hidden flex flex-col"
                  style={{
                    borderColor: line,
                    boxShadow:
                      "0 1px 1px rgba(0,0,0,0.04), 0 20px 40px -20px rgba(0,0,0,0.08)",
                    marginTop: i === 0 ? 0 : `${i * 12}px`,
                    willChange: "transform",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="font-mono text-[12px] uppercase tracking-[0.18em]"
                      style={{ color: violet, fontWeight: 600 }}
                    >
                      Step {step.n} · {step.name}
                    </span>
                    <span className="text-[11px] uppercase tracking-[0.18em]" style={{ color: muted }}>
                      {i + 1} / {workflowSteps.length}
                    </span>
                  </div>
                  <h3
                    className="mt-6 leading-[1.05]"
                    style={{
                      fontSize: "clamp(1.5rem, 2.4vw, 2.2rem)",
                      letterSpacing: "-0.03em",
                      color: ink,
                      fontWeight: 600,
                    }}
                  >
                    {step.title}
                  </h3>
                  <p className="mt-4 text-[15px] leading-relaxed max-w-[480px]" style={{ color: muted }}>
                    {step.description}
                  </p>
                  <div className="flex-1 mt-6">
                    <WorkflowVisual step={i} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

function WorkflowVisual({ step }: { step: number }) {
  const visuals = [
    /* 01 Connect */
    <div key="0" className="rounded-xl border bg-white p-5" style={{ borderColor: line, backgroundColor: paper }}>
      <p className="text-[11px] uppercase tracking-[0.14em]" style={{ color: muted, fontWeight: 600 }}>Connect a brand</p>
      <div className="mt-3 flex items-center gap-2 px-3 h-10 rounded-md border bg-white" style={{ borderColor: line }}>
        <span className="text-neutral-400 font-mono text-[12px]">https://</span>
        <span className="font-mono text-[13px]" style={{ color: ink }}>acme.co</span>
        <div className="ml-auto h-6 w-6 rounded-md" style={{ backgroundColor: violet }} />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {["Crawled 142 pages", "Found 8 competitors", "Generated 96 prompts"].map((t) => (
          <div key={t} className="rounded-md border p-2.5" style={{ borderColor: line, backgroundColor: "#fff" }}>
            <span className="inline-block h-1 w-6 rounded-full mb-1.5" style={{ backgroundColor: violet }} />
            <p className="text-[11px]" style={{ color: ink, fontWeight: 500 }}>{t}</p>
          </div>
        ))}
      </div>
    </div>,
    /* 02 Query */
    <div key="1" className="rounded-xl border bg-white overflow-hidden" style={{ borderColor: line }}>
      {[
        { m: "ChatGPT", t: "Acme is consistently named alongside Linear and Notion as a top pick for...", h: true },
        { m: "Gemini", t: "Among modern alternatives, Acme stands out for its API-first approach..." },
        { m: "Perplexity", t: "According to G2 reviews, Acme rates 4.8/5 with fast onboarding..." },
      ].map((r, i) => (
        <div key={r.m} className="flex gap-4 p-4 border-b last:border-0" style={{ borderColor: line }}>
          <span
            className="font-mono text-[10.5px] uppercase tracking-[0.14em] mt-0.5 px-1.5 py-0.5 rounded shrink-0 h-fit"
            style={{
              backgroundColor: r.h ? violet : line,
              color: r.h ? "#fff" : ink,
              fontWeight: 600,
            }}
          >
            {r.m}
          </span>
          <p className="text-[13px] leading-relaxed" style={{ color: ink }}>
            <span style={{ backgroundColor: violetSoft, color: violet, padding: "1px 4px", borderRadius: 3, fontWeight: 600 }}>Acme</span>
            {r.t.replace("Acme", "")}
          </p>
        </div>
      ))}
    </div>,
    /* 03 Score */
    <div key="2" className="rounded-xl border bg-white p-5" style={{ borderColor: line }}>
      <div className="flex items-baseline justify-between">
        <span style={{ fontSize: "56px", fontWeight: 600, color: ink, letterSpacing: "-0.03em", lineHeight: 1 }}>
          78<span style={{ fontSize: "20px", color: muted }}>/100</span>
        </span>
        <span className="font-mono text-[11px]" style={{ color: violet, fontWeight: 600 }}>▲ 11.4 vs last month</span>
      </div>
      <div className="mt-5 space-y-2.5">
        {[
          { l: "Visibility", v: 82 },
          { l: "Citations", v: 71 },
          { l: "Sentiment", v: 84 },
          { l: "Share of voice", v: 64 },
        ].map((m) => (
          <div key={m.l} className="flex items-center gap-3">
            <span className="text-[12px] w-28" style={{ color: muted }}>{m.l}</span>
            <div className="flex-1 h-1.5 rounded-full" style={{ backgroundColor: line }}>
              <div className="h-full rounded-full" style={{ width: `${m.v}%`, backgroundColor: violet }} />
            </div>
            <span className="font-mono text-[11.5px] w-8 text-right" style={{ color: ink, fontWeight: 500 }}>{m.v}</span>
          </div>
        ))}
      </div>
    </div>,
    /* 04 Act */
    <div key="3" className="rounded-xl border bg-white p-5" style={{ borderColor: line }}>
      <p className="text-[11px] uppercase tracking-[0.14em]" style={{ color: muted, fontWeight: 600 }}>Recommended actions</p>
      <div className="mt-3 space-y-2">
        {[
          { p: "High", t: "Add FAQPage schema to /pricing", e: "+8% visibility" },
          { p: "High", t: "Refresh G2 review snippets in product pages", e: "+5% citations" },
          { p: "Med", t: "Publish Reddit AMA recap as long-form", e: "+3% mentions" },
        ].map((a) => (
          <div key={a.t} className="flex items-center gap-3 p-3 rounded-md border" style={{ borderColor: line }}>
            <span
              className="text-[10px] uppercase tracking-[0.14em] px-1.5 py-0.5 rounded font-semibold"
              style={{
                backgroundColor: a.p === "High" ? violetSoft : line,
                color: a.p === "High" ? violet : muted,
              }}
            >
              {a.p}
            </span>
            <p className="flex-1 text-[12.5px]" style={{ color: ink, fontWeight: 500 }}>{a.t}</p>
            <span className="font-mono text-[11px]" style={{ color: violet }}>{a.e}</span>
          </div>
        ))}
      </div>
    </div>,
  ];
  return visuals[step] || null;
}

/* ═════════════════════════════════════════════════════
   8. Comparison table
   ═════════════════════════════════════════════════════ */
function Compare() {
  const rows = [
    { f: "Multi-engine query coverage", us: "ChatGPT, Gemini, Perplexity, Copilot, Claude", others: "Single engine" },
    { f: "Daily refresh cadence", us: "Hourly + on-demand", others: "Weekly snapshots" },
    { f: "Citation source attribution", us: "Per-prompt, per-engine", others: "Aggregate only" },
    { f: "Sentiment analysis", us: "Tone, framing, trust", others: "Polarity only" },
    { f: "Remediation agent", us: "Auto-PRs to your repo", others: "—" },
  ];
  return (
    <section id="compare" className="py-24 md:py-28">
      <Container>
        <Reveal className="mb-12 max-w-[760px]">
          <p className="text-[11px] uppercase tracking-[0.22em] mb-3" style={{ color: violet, fontWeight: 600 }}>
            04 — The comparison
          </p>
          <h2
            className="leading-[1.02]"
            style={{
              fontSize: "clamp(2rem, 4vw, 3.4rem)",
              letterSpacing: "-0.04em",
              color: ink,
              fontWeight: 600,
            }}
          >
            Where SEO tools{" "}
            <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400 }}>go blind</span>
            , AEO begins.
          </h2>
        </Reveal>

        <Reveal>
          <div className="rounded-2xl border overflow-hidden bg-white" style={{ borderColor: line }}>
            <div className="grid grid-cols-[1.4fr_1fr_1fr] text-[11px] uppercase tracking-[0.14em] border-b" style={{ borderColor: line, backgroundColor: paper, color: muted }}>
              <div className="p-4">Capability</div>
              <div
                className="p-4 border-l flex items-center gap-2"
                style={{ borderColor: line, backgroundColor: violetSoft, color: violet, fontWeight: 700 }}
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: violet }} />
                codepup.ai
              </div>
              <div className="p-4 border-l" style={{ borderColor: line }}>Other tools</div>
            </div>
            {rows.map((r, i) => (
              <div
                key={r.f}
                className="grid grid-cols-[1.4fr_1fr_1fr] text-[13.5px]"
                style={{ borderTop: i === 0 ? "none" : `1px solid ${line}` }}
              >
                <div className="p-5" style={{ color: ink, fontWeight: 500 }}>{r.f}</div>
                <div className="p-5 border-l" style={{ borderColor: line, color: ink, backgroundColor: "rgba(251,238,229,0.4)" }}>
                  <span className="inline-flex items-center gap-2">
                    <Check />
                    {r.us}
                  </span>
                </div>
                <div className="p-5 border-l" style={{ borderColor: line, color: muted }}>
                  {r.others === "—" ? <Dash /> : r.others}
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      </Container>
    </section>
  );
}

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="shrink-0">
      <circle cx="7" cy="7" r="7" fill={violet} />
      <path d="M4 7.2L6 9.2L10 5.2" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function Dash() {
  return (
    <span
      className="inline-flex items-center justify-center h-3.5 w-3.5 rounded-full"
      style={{ border: `1px solid ${line}` }}
    >
      <span className="h-px w-1.5 bg-neutral-400" />
    </span>
  );
}

/* ═════════════════════════════════════════════════════
   9. Testimonial — single, refined
   ═════════════════════════════════════════════════════ */
function Testimonial() {
  return (
    <section className="py-20 md:py-28" style={{ backgroundColor: ink, color: "#fff" }}>
      <Container>
        <Reveal>
          <div className="grid grid-cols-12 gap-8 items-start">
            <div className="col-span-12 md:col-span-2">
              <p className="text-[11px] uppercase tracking-[0.22em] text-neutral-500 font-semibold">
                In their words
              </p>
            </div>
            <div className="col-span-12 md:col-span-10">
              <p
                className="leading-[1.15] max-w-[940px]"
                style={{
                  fontSize: "clamp(1.6rem, 2.6vw, 2.6rem)",
                  letterSpacing: "-0.025em",
                  fontWeight: 500,
                }}
              >
                &ldquo;Within six weeks we went from being{" "}
                <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400, color: "#fbcbb4" }}>
                  unmentioned
                </span>{" "}
                in ChatGPT answers to cited in 78% of relevant queries. The
                remediation specs alone paid for the platform.&rdquo;
              </p>
              <div className="mt-10 flex items-center gap-4">
                <div
                  className="h-11 w-11 rounded-full"
                  style={{ background: `linear-gradient(135deg, ${violet}, #f472b6)` }}
                />
                <div>
                  <p className="text-[14px] font-semibold">Lily Park</p>
                  <p className="text-[13px] text-neutral-400">VP, Search Strategy · Amsive</p>
                </div>
                <div className="ml-auto hidden md:flex items-center gap-2 text-[12px] text-neutral-500">
                  <span className="font-mono" style={{ color: "#fbcbb4" }}>+78%</span>
                  <span>citation rate</span>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}

/* ═════════════════════════════════════════════════════
   10. Stats strip
   ═════════════════════════════════════════════════════ */
function Stats() {
  const stats = [
    { v: "2,400+", l: "brands tracked daily" },
    { v: "8.4M", l: "AI prompts queried / month" },
    { v: "3.2×", l: "avg. citation lift in 90 days" },
    { v: "5", l: "AI engines covered" },
  ];
  return (
    <section className="border-y" style={{ borderColor: line, backgroundColor: paper }}>
      <Container>
        <div className="grid grid-cols-2 md:grid-cols-4">
          {stats.map((s, i) => (
            <Reveal key={s.l} delay={i * 0.05}>
              <div
                className="py-12 px-4"
                style={{
                  borderRight: i < 3 ? `1px solid ${line}` : "none",
                }}
              >
                <p
                  className="leading-none"
                  style={{
                    fontSize: "clamp(2rem, 4vw, 3.2rem)",
                    fontWeight: 600,
                    color: ink,
                    letterSpacing: "-0.04em",
                  }}
                >
                  {s.v}
                </p>
                <p className="mt-3 text-[13px]" style={{ color: muted }}>
                  {s.l}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}

/* ═════════════════════════════════════════════════════
   11. Final CTA
   ═════════════════════════════════════════════════════ */
function FinalCTA() {
  return (
    <section className="py-24 md:py-32 relative overflow-hidden" style={{ backgroundColor: "#fff" }}>
      {/* violet glow */}
      <div
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[-300px] h-[600px] w-[1100px]"
        style={{
          background: "radial-gradient(closest-side, rgba(217,119,87,0.18), transparent 70%)",
        }}
      />
      <Container className="relative">
        <Reveal>
          <div className="text-center max-w-[820px] mx-auto">
            <p className="text-[11px] uppercase tracking-[0.22em] mb-4" style={{ color: violet, fontWeight: 600 }}>
              Start tracking
            </p>
            <h2
              className="leading-[1]"
              style={{
                fontSize: "clamp(2.4rem, 5.5vw, 4.8rem)",
                letterSpacing: "-0.045em",
                color: ink,
                fontWeight: 600,
              }}
            >
              Be the brand AI{" "}
              <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400, color: violet }}>
                recommends
              </span>
              .
            </h2>
            <p className="mt-6 text-[17px] leading-[1.55] max-w-[520px] mx-auto" style={{ color: muted }}>
              Connect a domain and watch your first visibility report build in
              under 90 seconds.
            </p>
            <div className="mt-9 flex items-center justify-center gap-3 flex-wrap">
              <Link
                href="/sign-up"
                className="inline-flex items-center h-12 px-6 rounded-[10px] text-[15px] font-medium text-white"
                style={{
                  background: `linear-gradient(180deg, ${violet} 0%, #b85f3f 100%)`,
                  boxShadow:
                    "0 1px 0 rgba(255,255,255,0.25) inset, 0 12px 32px -8px rgba(217,119,87,0.55)",
                }}
              >
                Start free trial
                <svg width="14" height="14" viewBox="0 0 12 12" fill="none" className="ml-2">
                  <path d="M3 6h6m0 0L6 3m3 3L6 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <Link
                href="/sign-up"
                className="inline-flex items-center h-12 px-6 rounded-[10px] text-[15px] font-medium border bg-white hover:bg-neutral-50 transition-colors"
                style={{ borderColor: line, color: ink }}
              >
                Sign up
              </Link>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}

/* ═════════════════════════════════════════════════════
   12. Footer
   ═════════════════════════════════════════════════════ */
function Footer() {
  return (
    <footer className="border-t pt-16 pb-10" style={{ borderColor: line, backgroundColor: paper }}>
      <Container>
        <div className="grid grid-cols-12 gap-8 mb-12">
          <div className="col-span-12 md:col-span-7">
            <Link href="/" className="flex items-center gap-2">
              <div className="relative h-7 w-7">
                <div className="absolute inset-0 rounded-[7px]" style={{ backgroundColor: ink }} />
                <div className="absolute inset-[5px] rounded-[3px]" style={{ backgroundColor: violet }} />
              </div>
              <span
                className="text-[15px]"
                style={{ color: ink, fontWeight: 600, letterSpacing: "-0.02em" }}
              >
                codepup<span style={{ color: violet }}>.</span>ai
              </span>
            </Link>
            <p className="mt-5 text-[13.5px] leading-relaxed max-w-[380px]" style={{ color: muted }}>
              The Answer Engine Optimization platform for marketing teams that
              need to be found — and recommended — by AI.
            </p>
          </div>
          <div className="col-span-12 md:col-span-5 flex flex-wrap items-start gap-x-10 gap-y-3 md:justify-end text-[13.5px]">
            <Link href="/pricing" className="text-neutral-700 hover:text-neutral-950 transition-colors">
              Pricing
            </Link>
            <Link href="/sign-in" className="text-neutral-700 hover:text-neutral-950 transition-colors">
              Sign in
            </Link>
            <Link href="/sign-up" className="text-neutral-700 hover:text-neutral-950 transition-colors">
              Sign up
            </Link>
          </div>
        </div>

        <div className="pt-8 border-t flex items-center justify-between flex-wrap gap-4" style={{ borderColor: line }}>
          <p className="text-[12px]" style={{ color: muted }}>
            © 2026 codepup.ai · Built for the AI-first web.
          </p>
        </div>

        {/* huge wordmark */}
        <div
          className="mt-10 select-none text-center leading-[0.9] pb-4"
          style={{
            fontSize: "clamp(5rem, 16vw, 14rem)",
            fontFamily: serif,
            fontStyle: "italic",
            fontWeight: 400,
            letterSpacing: "-0.04em",
            color: ink,
          }}
        >
          codepup<span style={{ color: violet }}>.</span>ai
        </div>
      </Container>
    </footer>
  );
}

/* ═════════════════════════════════════════════════════
   Page
   ═════════════════════════════════════════════════════ */
export default function LandingPage() {
  return (
    <main
      className="min-h-screen"
      style={{
        fontFamily: '"DM Sans", system-ui, sans-serif',
        backgroundColor: "#fff",
        color: ink,
      }}
    >
      <Navbar />
      <Hero />
      <DashboardShowcase/>
      <Manifesto />
      <Features />
      <Workflow />
      <Compare />
      <Testimonial />
      <Stats />
      <FinalCTA />
      <Footer />
    </main>
  );
}

