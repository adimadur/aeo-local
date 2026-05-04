"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useOnboardingStore } from "@/lib/onboarding-store";
import {
  CATEGORIES_COUNT,
  PROMPTS_PER_CATEGORY,
  INDUSTRIES,
} from "@/lib/generation-constants";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface BrandDetails {
  url: string;
  name: string;
  description: string;
  industry: string;
  products: string;
  country: string;
  domain: string;
  crawledContent?: string;
  brandAliases?: string[];
}

interface CategoryData {
  name: string;
  description: string;
}

interface PromptData {
  categoryName: string;
  text: string;
  enabled: boolean;
}

// ---------------------------------------------------------------------------
// Right panel illustrations
// ---------------------------------------------------------------------------

function Step1Visual() {
  return (
    <div className="flex flex-col items-center gap-8 text-center">
      {/* Animated globe/search icon */}
      <div className="relative">
        <div className="h-32 w-32 rounded-3xl bg-zinc-900 flex items-center justify-center">
          <svg
            className="h-16 w-16 text-white"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
          </svg>
        </div>
        {/* Pulsing ring */}
        <div
          className="absolute inset-0 rounded-3xl bg-zinc-900/20 animate-ping"
          style={{ animationDuration: "2s" }}
        />
      </div>
      <div>
        <p className="text-lg font-semibold text-zinc-800">
          Enter your website
        </p>
        <p className="text-sm text-zinc-500 mt-1 max-w-[240px]">
          We&apos;ll crawl your site and extract brand information automatically
        </p>
      </div>
    </div>
  );
}

function Step2Visual() {
  return (
    <div className="flex flex-col items-center gap-8 text-center">
      <div className="grid grid-cols-2 gap-3">
        {["Discovery", "Comparison", "Problem", "Info", "Purchase"].map(
          (label, i) => (
            <div
              key={label}
              className={`rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-600 shadow-sm transition-all ${i < 3 ? "animate-pulse" : ""}`}
              style={{
                animationDelay: `${i * 200}ms`,
                animationDuration: "2s",
              }}
            >
              {label}
            </div>
          ),
        )}
      </div>
      <div>
        <p className="text-lg font-semibold text-zinc-800">
          AI-powered categories
        </p>
          <p className="text-sm text-zinc-500 mt-1 max-w-[240px]">
          We analyze your brand to find the right prompt categories
          </p>
      </div>
    </div>
  );
}

function Step3Visual() {
  return (
    <div className="flex flex-col items-center gap-8 text-center">
      {/* Animated checkboxes */}
      <div className="flex flex-col gap-2 w-48">
        {[true, true, false, true, false].map((checked, i) => (
          <div
            key={i}
            className="flex items-center gap-3 rounded-xl bg-white border border-zinc-200 px-3 py-2 shadow-sm"
            style={{ opacity: 0.5 + i * 0.1 }}
          >
            <div
              className={`h-4 w-4 rounded border ${checked ? "bg-zinc-900 border-zinc-900" : "border-zinc-300"}`}
            >
              {checked && (
                <svg
                  className="h-4 w-4 text-white"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                >
                  <path
                    d="M5 13l4 4L19 7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
            <div className="h-2 rounded-full bg-zinc-200 flex-1" />
          </div>
        ))}
      </div>
      <div>
        <p className="text-lg font-semibold text-zinc-800">
          Customize your prompts
        </p>
        <p className="text-sm text-zinc-500 mt-1 max-w-[240px]">
          Enable, edit, or remove prompts before running your analysis
        </p>
      </div>
    </div>
  );
}

function RightPanel({ step }: { step: number }) {
  return (
    <div className="hidden lg:flex w-[45%] bg-zinc-100/50 border-l border-zinc-200 items-center justify-center p-12 sticky top-0 h-[100dvh]">
      {step === 1 && <Step1Visual />}
      {step === 2 && <Step2Visual />}
      {step === 3 && <Step3Visual />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step Indicator
// ---------------------------------------------------------------------------

const STEP_LABELS = ["Brand Details", "Categories", "Prompts"];

function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-center justify-center gap-0 mb-6">
      {STEP_LABELS.map((label, i) => {
        const step = i + 1;
        const isActive = step === current;
        const isCompleted = step < current;

        return (
          <div key={label} className="flex items-center">
            {/* Connector line before (except first) */}
            {i > 0 && (
              <div
                className={`h-px w-12 sm:w-16 transition-colors duration-300 ${
                  isCompleted || isActive ? "bg-zinc-900" : "bg-zinc-200"
                }`}
              />
            )}
            <div className="flex flex-col items-center gap-1.5">
              {/* Circle */}
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium transition-all duration-300 ${
                  isCompleted
                    ? "bg-zinc-900 text-white"
                    : isActive
                      ? "bg-zinc-900 text-white"
                      : "border-2 border-zinc-300 text-zinc-400"
                }`}
              >
                {isCompleted ? (
                  <svg
                    className="h-3.5 w-3.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={3}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                ) : (
                  step
                )}
              </div>
              {/* Label */}
              <span
                className={`text-xs whitespace-nowrap transition-colors duration-300 ${
                  isActive || isCompleted
                    ? "text-zinc-900 font-medium"
                    : "text-zinc-400"
                }`}
              >
                {label}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Skeleton helpers
// ---------------------------------------------------------------------------

function SkeletonLine({ className = "" }: { className?: string }) {
  return (
    <div className={`h-4 rounded-lg bg-zinc-100 animate-pulse ${className}`} />
  );
}

function SkeletonInput() {
  return <div className="h-10 rounded-xl bg-zinc-100 animate-pulse" />;
}

function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
      <SkeletonLine className="w-2/3 h-5" />
      <SkeletonLine className="w-full" />
      <SkeletonLine className="w-4/5" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Input components
// ---------------------------------------------------------------------------

const inputClassName =
  "w-full rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none transition focus:border-zinc-400 focus:ring-2 focus:ring-zinc-900/10 disabled:opacity-50";

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-zinc-700 mb-1.5">
        {label}
      </label>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 1: Brand Details
// ---------------------------------------------------------------------------

function StepBrandDetails({
  brand,
  setBrand,
  onContinue,
  clearDownstream,
}: {
  brand: BrandDetails | null;
  setBrand: (b: BrandDetails) => void;
  onContinue: () => void;
  clearDownstream: () => void;
}) {
  const [url, setUrl] = useState(brand?.url ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [duplicateBrandId, setDuplicateBrandId] = useState<string | null>(null);
  const [analyzed, setAnalyzed] = useState(!!brand);
  const [form, setForm] = useState<BrandDetails | null>(brand);
  const toastTimerRef = useRef<number | null>(null);

  function showToast(message: string) {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 5000);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  function updateField(field: keyof BrandDetails, value: string) {
    if (!form) return;
    const updated = { ...form, [field]: value };
    setForm(updated);
    setBrand(updated);
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    let normalized = url.trim();
    if (normalized && !/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }
    try {
      new URL(normalized);
    } catch {
      setError("Please enter a valid URL.");
      return;
    }

    setLoading(true);
    setDuplicateBrandId(null);
    try {
      const res = await fetch("/api/onboarding/brand-details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: normalized }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "duplicate_brand" && data.existingBrandId) {
          setDuplicateBrandId(data.existingBrandId);
          setError(data.message ?? "You already have a brand for this domain.");
        } else {
          const crawlBlocked =
            data?.reason === "api_blocked_and_no_sitemap" ||
            data?.reason === "sitemap_empty" ||
            data?.reason === "non_shopify";
          if (crawlBlocked) {
            setError(null);
            showToast(
              "We couldn’t analyze this website because it blocks automated access (robots/sitemap restrictions). Please try another website URL.",
            );
          } else {
            setError(data.message ?? data.error ?? "Failed to analyze site.");
          }
        }
        return;
      }
      const brandData: BrandDetails = {
        url: data.url || normalized,
        name: data.name || "",
        description: data.description || "",
        industry: data.industry || "",
        products: data.products || "",
        country: data.country || "United States",
        domain: data.domain || "",
        crawledContent: data.crawledContent || "",
        brandAliases: data.brandAliases || [],
      };

      clearDownstream();
      setForm(brandData);
      setBrand(brandData);
      setAnalyzed(true);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Network connection failed."
          : "Something went wrong.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 top-4 z-50 max-w-md rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      <h1 className="text-xl font-bold tracking-tight text-zinc-900 text-center mb-1">
        Add your brand
      </h1>
      <p className="text-sm text-zinc-500 text-center mb-6">
        Enter your website URL and we&apos;ll analyze it.
      </p>

      {/* URL input + Analyze */}
      <form onSubmit={handleAnalyze} className="flex gap-2 mb-6">
        <input
          type="text"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (analyzed) setAnalyzed(false);
          }}
          placeholder="https://yoursite.com"
          disabled={loading}
          className={`${inputClassName} flex-1`}
        />
        <button
          type="submit"
          disabled={loading || !url.trim()}
          className="shrink-0 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? "Analyzing..." : "Analyze"}
        </button>
      </form>

      {error && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-xl px-4 py-3 mb-6 flex flex-col gap-2">
          <p>{error}</p>
          {duplicateBrandId && (
            <a
              href={`/dashboard/${duplicateBrandId}`}
              className="self-start rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              Open existing brand →
            </a>
          )}
        </div>
      )}

      {/* Loading animation */}
      {loading && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 flex flex-col items-center gap-5">
          <div className="relative">
            <svg
              className="h-10 w-10 animate-spin text-zinc-300"
              viewBox="0 0 24 24"
              fill="none"
            >
              <circle
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="2.5"
                className="opacity-20"
              />
              <path
                d="M12 2a10 10 0 0 1 10 10"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                className="text-zinc-900"
              />
            </svg>
          </div>
          <div className="text-center">
            <p className="text-sm font-medium text-zinc-800">
              Analyzing your website
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Crawling pages, detecting brand info...
            </p>
          </div>
          <div className="w-full space-y-2 mt-2">
            {[
              "Crawling pages...",
              "Extracting brand identity...",
              "Detecting products & industry...",
            ].map((step, i) => (
              <div
                key={i}
                className="flex items-center gap-2 text-xs text-zinc-400"
                style={{ animationDelay: `${i * 600}ms` }}
              >
                <div
                  className="h-1.5 w-1.5 rounded-full bg-zinc-300 animate-pulse"
                  style={{ animationDelay: `${i * 200}ms` }}
                />
                {step}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editable form after analysis */}
      {analyzed && form && !loading && (
        <div className="space-y-4">
          <FormField label="Brand Name">
            <input
              type="text"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              className={inputClassName}
            />
          </FormField>

          <FormField label="Description">
            <textarea
              value={form.description}
              onChange={(e) => updateField("description", e.target.value)}
              rows={3}
              className={`${inputClassName} resize-none`}
            />
          </FormField>

          <FormField label="Industry">
            <select
              value={form.industry}
              onChange={(e) => updateField("industry", e.target.value)}
              className={inputClassName}
            >
              <option value="" disabled>
                Select an industry…
              </option>
              {INDUSTRIES.map((ind) => (
                <option key={ind} value={ind}>
                  {ind}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Products / Services">
            <input
              type="text"
              value={form.products}
              onChange={(e) => updateField("products", e.target.value)}
              className={inputClassName}
            />
          </FormField>

          <FormField label="Target Country">
            <select
              value={form.country}
              onChange={(e) => updateField("country", e.target.value)}
              className={inputClassName}
            >
              {[
                "United States",
                "United Kingdom",
                "India",
                "Canada",
                "Australia",
                "Germany",
                "France",
                "Japan",
                "Brazil",
                "Mexico",
                "Netherlands",
                "Italy",
                "Spain",
                "Singapore",
                "UAE",
                "South Korea",
                "Indonesia",
                "Thailand",
                "Philippines",
                "Global",
              ].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </FormField>

          <div className="sticky bottom-0 bg-zinc-50/95 backdrop-blur border-t border-zinc-200 px-6 py-4 -mx-6 mt-6">
            <button
              type="button"
              onClick={onContinue}
              disabled={!form.name.trim()}
              className="w-full rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Continue
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 2: Prompt Categories
// ---------------------------------------------------------------------------

function StepCategories({
  brand,
  categories,
  setCategories,
  onContinue,
  onBack,
  readOnly = false,
  maxCategories,
}: {
  brand: BrandDetails;
  categories: CategoryData[];
  setCategories: (c: CategoryData[]) => void;
  onContinue: () => void;
  onBack: () => void;
  readOnly?: boolean;
  maxCategories: number;
}) {
  const [loading, setLoading] = useState(categories.length === 0);
  const [error, setError] = useState<string | null>(null);
  const hasFetchedRef = useRef(false);

  const fetchCategories = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/onboarding/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: brand.name,
          description: brand.description,
          industry: brand.industry,
          products: brand.products,
          country: brand.country,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to generate categories.");
        return;
      }
      setCategories(data.categories || []);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [brand, setCategories]);

  useEffect(() => {
    if (categories.length === 0 && !hasFetchedRef.current) {
      hasFetchedRef.current = true;
      fetchCategories();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateName(index: number, value: string) {
    const updated = [...categories];
    updated[index] = { ...updated[index], name: value };
    setCategories(updated);
  }

  function deleteCategory(index: number) {
    setCategories(categories.filter((_, i) => i !== index));
  }

  function addCategory() {
    if (categories.length >= maxCategories) return;
    setCategories([
      ...categories,
      { name: "New Category", description: "Custom category" },
    ]);
    // Focus the new category's input after render
    setTimeout(() => {
      const el = document.getElementById(
        `cat-name-${categories.length}`,
      ) as HTMLInputElement | null;
      el?.focus();
      el?.select();
    }, 50);
  }

  return (
    <div>
        <h1 className="text-xl font-bold tracking-tight text-zinc-900 text-center mb-1">
          Prompt Categories
        </h1>
      <p className="text-sm text-zinc-500 text-center mb-4">
        {readOnly
          ? "Categories are locked after prompts are generated."
          : `We generated ${maxCategories} categories of questions users ask AI about your space.`}
      </p>
      {readOnly && (
        <div className="flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2.5 mb-4 text-xs text-zinc-500">
          <svg
            className="h-4 w-4 shrink-0 text-zinc-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
          To edit categories, you&apos;ll need to regenerate prompts. Go back to
          modify and re-generate.
        </div>
      )}

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5 mb-4">
          {error}
        </p>
      )}

      {loading ? (
        <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="px-4 py-3 space-y-1.5">
              <SkeletonLine className="w-1/3 h-4" />
              <SkeletonLine className="w-2/3 h-3" />
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
          {categories.map((cat, i) => {
            const inputId = `cat-name-${i}`;
            return (
              <div
                key={i}
                className="flex items-center gap-3 px-4 py-3 group cursor-text"
                onClick={() => {
                  const el = document.getElementById(
                    inputId,
                  ) as HTMLInputElement | null;
                  el?.focus();
                }}
              >
                <div className="flex-1 min-w-0">
                  <input
                    id={inputId}
                    type="text"
                    value={cat.name}
                    onChange={(e) => updateName(i, e.target.value)}
                    disabled={readOnly}
                    className={`w-full text-sm font-semibold text-zinc-900 bg-transparent border-none outline-none px-0 py-0 focus:ring-0 caret-zinc-900 selection:bg-zinc-200 selection:text-zinc-900 ${readOnly ? "cursor-default" : "cursor-text"}`}
                  />
                  <p className="text-xs text-zinc-400 leading-snug mt-0.5 truncate pointer-events-none">
                    {cat.description}
                  </p>
                </div>
                {!readOnly && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const el = document.getElementById(
                          inputId,
                        ) as HTMLInputElement | null;
                        el?.focus();
                        el?.select();
                      }}
                      className="p-1 rounded-md hover:bg-zinc-100 transition-colors shrink-0"
                    >
                      <svg
                        className="h-3.5 w-3.5 text-zinc-300 group-hover:text-zinc-500"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                        />
                      </svg>
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteCategory(i);
                        }}
                        className="p-1 rounded-md hover:bg-red-50 transition-colors"
                        title="Delete category"
                      >
                        <svg
                          className="h-3.5 w-3.5 text-zinc-300 hover:text-red-400"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M6 18L18 6M6 6l12 12"
                          />
                        </svg>
                      </button>
                    )}
                  </>
                )}
                {readOnly && (
                  <svg
                    className="h-3.5 w-3.5 text-zinc-200 shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add category button or limit message — hidden in readonly mode */}
      {!loading && !readOnly && categories.length < maxCategories && (
        <button
          type="button"
          onClick={addCategory}
          className="w-full mt-3 rounded-xl border border-dashed border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-500 hover:border-zinc-400 hover:text-zinc-700 hover:bg-zinc-50 transition-all flex items-center justify-center gap-2"
        >
          <svg
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 4v16m8-8H4"
            />
          </svg>
          Add category ({categories.length}/{maxCategories})
        </button>
      )}
      {!loading && !readOnly && categories.length >= maxCategories && (
        <p className="mt-3 text-xs text-zinc-400 text-center">
          Maximum {maxCategories} categories per brand.
        </p>
      )}

      <div className="sticky bottom-0 bg-zinc-50/95 backdrop-blur border-t border-zinc-200 px-6 py-4 -mx-6 mt-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="text-sm text-zinc-500 hover:text-zinc-700 transition-colors"
          >
            &larr; Back
          </button>
          <button
            type="button"
            onClick={onContinue}
            disabled={loading || categories.length === 0}
            className="flex-1 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Generate Prompts
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 3: Prompt Editor
// ---------------------------------------------------------------------------

function StepPrompts({
  brand,
  categories,
  prompts,
  setPrompts,
  updatePrompt,
  deletePrompt,
  onBack,
  onComplete,
  maxPromptsPerCategory,
}: {
  brand: BrandDetails;
  categories: CategoryData[];
  prompts: PromptData[];
  setPrompts: (p: PromptData[]) => void;
  updatePrompt: (index: number, data: Partial<PromptData>) => void;
  deletePrompt: (index: number) => void;
  onBack: () => void;
  onComplete: () => void;
  maxPromptsPerCategory: number;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(prompts.length === 0);
  const [saving, setSaving] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const hasFetchedRef = useRef(false);

  const fetchPrompts = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/onboarding/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: brand.name,
          description: brand.description,
          industry: brand.industry,
          products: brand.products,
          country: brand.country,
          domain: brand.domain,
          categories: categories.map((c) => ({
            name: c.name,
            description: c.description,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to generate prompts.");
        return;
      }
      // All prompts enabled - backend will select which to run
      const allPrompts = (data.prompts || []).map(
        (p: { categoryName: string; text: string }) => ({
          ...p,
          enabled: true,
        }),
      );
      setPrompts(allPrompts);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [brand, categories, setPrompts]);

  useEffect(() => {
    if (prompts.length === 0 && !hasFetchedRef.current) {
      hasFetchedRef.current = true;
      fetchPrompts();
    }
  }, []);

  function updateText(index: number, text: string) {
    updatePrompt(index, { text });
  }

  function addPrompt(categoryName: string) {
    const categoryPrompts = prompts.filter(
      (p) => p.categoryName === categoryName,
    );
    if (categoryPrompts.length >= maxPromptsPerCategory) return;
    setPrompts([...prompts, { categoryName, text: "", enabled: true }]);
  }

  function toggleCollapse(categoryName: string) {
    // Accordion: only one category open at a time
    setCollapsed((prev) => {
      const isCurrentlyOpen = !prev[categoryName];
      // Close all, then toggle the clicked one
      const allClosed: Record<string, boolean> = {};
      Object.keys(grouped).forEach((k) => {
        allClosed[k] = true;
      });
      if (isCurrentlyOpen) {
        // It was open, close it
        return allClosed;
      }
      // Open only this one
      return { ...allClosed, [categoryName]: false };
    });
  }

  // Group all prompts by category (show all prompts during onboarding)
  const grouped: Record<string, { prompt: PromptData; index: number }[]> = {};
  prompts.forEach((p, i) => {
    if (!grouped[p.categoryName]) grouped[p.categoryName] = [];
    grouped[p.categoryName].push({ prompt: p, index: i });
  });

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      // Build categories payload with their prompts
      const categoryPayload = Object.entries(grouped).map(
        ([catName, items]) => ({
          name: catName,
          prompts: items.map((item) => ({
            text: item.prompt.text,
            enabled: true,  // All prompts enabled for onboarding run
          })),
        }),
      );

      const res = await fetch("/api/onboarding/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: brand.url,
          name: brand.name,
          description: brand.description,
          industry: brand.industry,
          products: brand.products,
          country: brand.country,
          crawledContent: brand.crawledContent,
          brandAliases: brand.brandAliases,
          categories: categoryPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save.");
        setSaving(false);
        return;
      }
      // Swap immediately to a redirect overlay so the user never sees
      // step-1 content re-render during navigation. The store reset is
      // deferred to OnboardingClient's unmount cleanup (via onComplete),
      // which avoids the "step-1 flash" between reset and route transition.
      setRedirecting(true);
      onComplete();
      router.refresh();
      // autostart=1 tells the new-report page to fire runReport() on mount.
      router.push(`/dashboard/${data.brand.id}/new-report?autostart=1`);
    } catch {
      setError("Network error. Please try again.");
      setSaving(false);
    }
  }

  if (redirecting) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900">
          <svg
            className="h-6 w-6 animate-spin text-white"
            viewBox="0 0 24 24"
            fill="none"
          >
            <circle
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="2.5"
              className="opacity-25"
            />
            <path
              d="M12 2a10 10 0 0 1 10 10"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div>
          <p className="text-base font-semibold text-zinc-900">
            Setting up your dashboard
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            Loading your brand workspace…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-xl font-bold tracking-tight text-zinc-900 text-center mb-1">
        Review Prompts
      </h1>
      <p className="text-sm text-zinc-500 text-center mb-6">
        Edit or remove prompts before starting your analysis.
      </p>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5 mb-4">
          {error}
        </p>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <SkeletonLine className="w-40 h-5" />
              {[1, 2, 3].map((j) => (
                <SkeletonLine key={j} className="w-full h-9" />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3">
            {Object.entries(grouped).map(([catName, items]) => {
              // Default to collapsed (accordion style)
              const isCollapsed = collapsed[catName] !== false;

              return (
                <div
                  key={catName}
                  className={`rounded-2xl border border-zinc-200 bg-white overflow-hidden transition-all ${!isCollapsed ? "col-span-1" : ""}`}
                >
                  {/* Category header */}
                  <button
                    type="button"
                    onClick={() => toggleCollapse(catName)}
                    className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-zinc-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-[10px] font-bold text-zinc-500">
                        {items.length}
                      </span>
                      <div className="min-w-0">
                        <span className="text-sm font-semibold text-zinc-900 block truncate">
                          {catName}
                        </span>
                        {isCollapsed && (
                          <span className="text-[11px] text-zinc-400">
                            {items.length} prompts
                          </span>
                        )}
                      </div>
                    </div>
                    <svg
                      className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
                        isCollapsed ? "" : "rotate-180"
                      }`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </button>

                  {/* Prompt rows */}
                  {!isCollapsed && (
                    <div className="border-t border-zinc-100 max-h-[340px] overflow-y-auto">
                      {items.map(({ prompt, index }) => (
                        <div
                          key={index}
                          className="flex items-center gap-2 px-4 py-2 border-b border-zinc-50 last:border-b-0"
                        >
                          {/* Editable text */}
                          <input
                            type="text"
                            value={prompt.text}
                            onChange={(e) => updateText(index, e.target.value)}
                            className="flex-1 text-[13px] text-zinc-700 bg-transparent border-none outline-none px-0 py-0 focus:ring-0"
                          />
                          {/* Delete */}
                          <button
                            type="button"
                            onClick={() => deletePrompt(index)}
                            className="shrink-0 p-1 text-zinc-300 hover:text-red-500 transition-colors"
                            title="Remove prompt"
                          >
                            <svg
                              className="h-3.5 w-3.5"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth={2}
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M6 18L18 6M6 6l12 12"
                              />
                            </svg>
                          </button>
                        </div>
                      ))}
                      {/* Add prompt button or limit message */}
                      {items.length < maxPromptsPerCategory ? (
                        <button
                          type="button"
                          onClick={() => addPrompt(catName)}
                          className="w-full flex items-center gap-2 px-4 py-2 text-xs text-zinc-400 hover:text-zinc-600 hover:bg-zinc-50 transition-colors"
                        >
                          <svg
                            className="h-3.5 w-3.5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M12 4v16m8-8H4"
                            />
                          </svg>
                          Add prompt ({items.length}/{maxPromptsPerCategory})
                        </button>
                      ) : (
                        <p className="px-4 py-2 text-[11px] text-zinc-400">
                          Maximum {maxPromptsPerCategory} prompts per category.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sticky summary bar */}
          <div className="sticky bottom-0 bg-zinc-50/95 backdrop-blur border-t border-zinc-200 px-6 py-4 -mx-6 mt-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={onBack}
                  className="text-sm text-zinc-500 hover:text-zinc-700 transition-colors"
                >
                  &larr; Back
                </button>
              </div>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? "Saving..." : "Save & Start Analysis"}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Wizard
// ---------------------------------------------------------------------------

export function OnboardingClient({
  clerkId,
}: {
  clerkId: string;
}) {
  const {
    step,
    brand,
    categories,
    prompts,
    setStep,
    setBrand,
    setCategories,
    setPrompts,
    updatePrompt,
    deletePrompt,
    clearDownstream,
    reset,
  } = useOnboardingStore();

  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const state = useOnboardingStore.getState();
    if (!state.ownerClerkId) {
      state.setOwner(clerkId);
    } else if (state.ownerClerkId !== clerkId) {
      state.adoptOwner(clerkId);
    }
    setHydrated(true);
  }, [clerkId]);

  const completedRef = useRef(false);
  useEffect(() => {
    return () => {
      if (completedRef.current) reset();
    };
  }, []);

  if (!hydrated) return null;

  return (
    <main className="min-h-[100dvh] bg-zinc-50/80 flex">
      {/* Left panel — form */}
      <div className="w-full lg:w-[55%] flex flex-col justify-center px-8 lg:px-16 py-8 overflow-y-auto">
        <StepIndicator current={step} />

        {step === 1 && (
          <StepBrandDetails
            brand={brand}
            setBrand={setBrand}
            onContinue={() => setStep(2)}
            clearDownstream={clearDownstream}
          />
        )}

        {step === 2 && brand && (
          <StepCategories
            brand={brand}
            categories={categories}
            setCategories={setCategories}
            onContinue={() => setStep(3)}
            onBack={() => setStep(1)}
            readOnly={prompts.length > 0}
            maxCategories={CATEGORIES_COUNT}
          />
        )}

        {step === 3 && brand && (
          <StepPrompts
            brand={brand}
            categories={categories}
            prompts={prompts}
            setPrompts={setPrompts}
            updatePrompt={updatePrompt}
            deletePrompt={deletePrompt}
            onBack={() => setStep(2)}
            onComplete={() => {
              completedRef.current = true;
            }}
            maxPromptsPerCategory={PROMPTS_PER_CATEGORY}
          />
        )}
      </div>

      {/* Right panel — illustration (hidden on mobile) */}
      <RightPanel step={step} />
    </main>
  );
}
