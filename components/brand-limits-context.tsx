"use client";

import { createContext, useContext } from "react";
import { LOCKED_LIMITS, type BrandLimits } from "@/lib/brand-access";

interface BrandLimitsValue {
  brandId: string;
  isUnlocked: boolean;
  limits: BrandLimits;
}

const BrandLimitsContext = createContext<BrandLimitsValue>({
  brandId: "",
  isUnlocked: false,
  limits: LOCKED_LIMITS,
});

export function BrandLimitsProvider({
  brandId,
  isUnlocked,
  limits,
  children,
}: {
  brandId: string;
  isUnlocked: boolean;
  limits: BrandLimits;
  children: React.ReactNode;
}) {
  return (
    <BrandLimitsContext.Provider value={{ brandId, isUnlocked, limits }}>
      {children}
    </BrandLimitsContext.Provider>
  );
}

export function useBrandLimits() {
  return useContext(BrandLimitsContext);
}
