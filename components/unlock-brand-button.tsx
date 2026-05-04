"use client";

import { useState } from "react";
import { BRAND_UNLOCK_PRICE_USD } from "@/lib/brand-access";

/**
 * Reusable "Unlock this brand — $29" CTA. POSTs to /api/stripe/checkout
 * with the brand's id and redirects to the Stripe-hosted checkout URL.
 */
export function UnlockBrandButton({
  brandId,
  className,
  label,
  resumeReportId,
}: {
  brandId: string;
  className?: string;
  label?: string;
  /** Partial report ID to auto-resume after payment success. */
  resumeReportId?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandId,
          ...(resumeReportId ? { resumeReportId } : {}),
        }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setError(data.error ?? "Could not start checkout");
    } catch {
      setError("Could not start checkout");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className={
          className ??
          "rounded-xl bg-zinc-900 px-6 py-2.5 text-sm font-medium text-white transition-all hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-60"
        }
      >
        {busy
          ? "Opening checkout…"
          : (label ?? `Unlock — $${BRAND_UNLOCK_PRICE_USD}`)}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
