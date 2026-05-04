import type { Recommendation, RemediationStep } from "@/lib/types";

// ═══════════════════════════════════════════════════════════════════════════
// FIX AGENT — shared types
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Per-step execution outcome. The agent runs each remediation step in order
 * and emits one of these per step.
 */
export type StepOutcome =
  | { status: "ok"; detail: string }
  | { status: "skipped"; reason: string }
  | { status: "manual"; instructions: string }
  | { status: "error"; error: string };

export interface StepResult {
  step: RemediationStep;
  outcome: StepOutcome;
  durationMs: number;
}

export interface RecommendationResult {
  recommendationId: string;
  intent: string;
  status: "applied" | "skipped" | "manual" | "failed" | "dry-run";
  steps: StepResult[];
  verifyResult?: { matched: boolean; detail: string };
  startedAt: string;
  finishedAt: string;
}

export interface ExecutorConfig {
  /**
   * If true, the agent validates the remediation plan and logs what it WOULD
   * do, but never actually calls the Shopify API. Safe default for the first
   * run on any store.
   */
  dryRun: boolean;
  /**
   * When true, app-install steps are reported as `manual` (the user must
   * click consent) instead of attempting an automated install. Required
   * for 3rd-party apps.
   */
  manualForAppInstall: boolean;
}

/**
 * Minimal Shopify Admin API credentials. For a real executor these come
 * from OAuth. For the dry-run phase they're optional.
 */
export interface ShopifyCreds {
  shopDomain: string; // "my-store.myshopify.com"
  accessToken: string; // Shopify Admin API access token
  apiVersion?: string; // default "2024-10"
}

/**
 * Lightweight logger that implementations can replace (console, pino, SSE stream).
 */
export type Logger = {
  info(msg: string, extra?: Record<string, unknown>): void;
  warn(msg: string, extra?: Record<string, unknown>): void;
  error(msg: string, extra?: Record<string, unknown>): void;
};

export const consoleLogger: Logger = {
  info: (msg, extra) =>
    console.log(`[fix-agent] ${msg}`, extra ?? ""),
  warn: (msg, extra) =>
    console.warn(`[fix-agent] ${msg}`, extra ?? ""),
  error: (msg, extra) =>
    console.error(`[fix-agent] ${msg}`, extra ?? ""),
};

export type ValidationIssue = {
  recommendationId: string;
  level: "error" | "warn";
  message: string;
};

export interface Plan {
  recommendations: Recommendation[];
  /** Total number of steps that would execute across all recs. */
  executableStepCount: number;
  /** Non-executable (strategy-only / manual) rec count — shown to user. */
  manualRecommendationCount: number;
  issues: ValidationIssue[];
}
