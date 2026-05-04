"use client";

import { useBrandLimits } from "@/components/brand-limits-context";
import { UnlockBrandButton } from "@/components/unlock-brand-button";

/**
 * Generic blur-overlay gate. Pass `allowed` directly, OR omit it and the
 * component will read brand-unlock state from <BrandLimitsProvider>.
 */
export function UpgradeGate({
  allowed,
  feature,
  children,
}: {
  allowed?: boolean;
  feature: string;
  children: React.ReactNode;
}) {
  const { isUnlocked, brandId } = useBrandLimits();
  const effectiveAllowed = allowed ?? isUnlocked;

  if (effectiveAllowed) return <>{children}</>;

  return (
    <div className="relative">
      <div className="blur-sm select-none pointer-events-none opacity-60">
        {children}
      </div>
      <div className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-[2px] rounded-2xl">
        <div className="flex flex-col items-center gap-3 text-center px-6 py-8">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 text-white">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-semibold text-zinc-900">{feature}</p>
            <p className="text-xs text-zinc-500 mt-0.5">
              Unlock this brand to access this feature
            </p>
          </div>
          {brandId && <UnlockBrandButton brandId={brandId} />}
        </div>
      </div>
    </div>
  );
}

/**
 * Inline locked badge — for small elements like buttons.
 */
export function LockedBadge() {
  return (
    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ml-1">
      LOCKED
    </span>
  );
}

/* Backwards-compat alias — old name still imported in places. */
export const ProBadge = LockedBadge;
