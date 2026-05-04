import type {
  GEOReport,
  Intent,
  Platform,
  Remediation,
  TechnicalAudit,
} from "@/lib/types";
import type { AEOProfile } from "@/lib/crawler";

/**
 * Context passed to every adapter builder. Holds everything a remediation
 * author might need: the crawl profile, the live audit, and the analyzed
 * report (minus the recommendation field to avoid circular dependency).
 */
export interface AdapterContext {
  aeo: AEOProfile;
  audit: TechnicalAudit | null;
  report: Omit<GEOReport, "recommendations" | "technicalAudit">;
}

export type RemediationBuilder = (ctx: AdapterContext) => Remediation;

/**
 * Platform adapter contract. One file per platform implements this.
 * `build` maps an Intent to a RemediationBuilder; intents the platform
 * can't handle are simply omitted (the analyzer will fall back to
 * strategy-only for those).
 */
export interface PlatformAdapter {
  platform: Platform;
  build: Partial<Record<Intent, RemediationBuilder>>;
}

/**
 * Helper for adapters: build a strategy-only remediation with a short brief.
 * Used for intents that require human judgment (content, brand dev, etc.).
 */
export function strategyOnly(brief: string): Remediation {
  return {
    kind: "strategy-only",
    effort: "L",
    impact: "medium",
    steps: [{ kind: "content-edit", targetUrls: [], brief }],
    verify: { method: "manual", signal: "Human review" },
  };
}
