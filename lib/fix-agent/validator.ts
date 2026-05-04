import type { Recommendation, RemediationStep } from "@/lib/types";
import type { Plan, ValidationIssue } from "./types";

// ═══════════════════════════════════════════════════════════════════════════
// PLAN VALIDATOR — checks that each recommendation's remediation is
// well-formed BEFORE the agent starts executing. Catches schema drift and
// bad fix-library authoring.
// ═══════════════════════════════════════════════════════════════════════════

const SHOPIFY_THEME_DIRS = /^(sections|snippets|templates|layout|config|assets|locales)\//;

function validateStep(
  step: RemediationStep,
  recId: string,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  switch (step.kind) {
    case "theme-file-create":
    case "theme-file-edit":
    case "theme-file-append": {
      if (!SHOPIFY_THEME_DIRS.test(step.file)) {
        issues.push({
          recommendationId: recId,
          level: "error",
          message: `theme file "${step.file}" is not in a known Shopify theme directory`,
        });
      }
      if (step.kind === "theme-file-create" && !step.content?.trim()) {
        issues.push({
          recommendationId: recId,
          level: "error",
          message: `theme-file-create step has empty content`,
        });
      }
      if (step.kind === "theme-file-append" && !step.snippet?.trim()) {
        issues.push({
          recommendationId: recId,
          level: "error",
          message: `theme-file-append step has empty snippet`,
        });
      }
      break;
    }

    case "app-install": {
      if (!/^https:\/\/apps\.shopify\.com\//.test(step.appStoreUrl)) {
        issues.push({
          recommendationId: recId,
          level: "error",
          message: `app-install URL must be on apps.shopify.com — got "${step.appStoreUrl}"`,
        });
      }
      if (!Array.isArray(step.configSteps) || step.configSteps.length === 0) {
        issues.push({
          recommendationId: recId,
          level: "warn",
          message: `app-install has no configSteps — user won't know what to do after install`,
        });
      }
      break;
    }

    case "admin-path": {
      if (!step.path.startsWith("/admin/")) {
        issues.push({
          recommendationId: recId,
          level: "warn",
          message: `admin-path "${step.path}" does not start with /admin/ — may not resolve`,
        });
      }
      break;
    }

    case "product-bulk-refresh": {
      if (step.count <= 0 || step.count > 500) {
        issues.push({
          recommendationId: recId,
          level: "error",
          message: `product-bulk-refresh count must be 1..500, got ${step.count}`,
        });
      }
      if (!step.brief?.trim()) {
        issues.push({
          recommendationId: recId,
          level: "error",
          message: `product-bulk-refresh has empty brief`,
        });
      }
      break;
    }

    case "content-edit":
    case "plugin-install":
    case "theme-file-edit":
      // covered above / no further checks
      break;
  }
  return issues;
}

/**
 * Build a Plan from a list of recommendations — validates each, counts
 * executable vs manual, and surfaces any authoring bugs as issues.
 */
export function buildPlan(recommendations: Recommendation[]): Plan {
  const issues: ValidationIssue[] = [];
  let executableStepCount = 0;
  let manualRecommendationCount = 0;

  for (const rec of recommendations) {
    if (!rec.remediation) {
      issues.push({
        recommendationId: rec.id,
        level: "error",
        message: `missing remediation field`,
      });
      continue;
    }

    const { kind, steps, verify } = rec.remediation;

    if (!verify?.signal?.trim()) {
      issues.push({
        recommendationId: rec.id,
        level: "warn",
        message: `empty verify.signal — fix can't be auto-verified`,
      });
    }

    if (kind === "strategy-only" || kind === "manual") {
      manualRecommendationCount++;
      continue;
    }

    if (!Array.isArray(steps) || steps.length === 0) {
      issues.push({
        recommendationId: rec.id,
        level: "error",
        message: `executable remediation has no steps`,
      });
      continue;
    }

    executableStepCount += steps.length;
    for (const step of steps) {
      issues.push(...validateStep(step, rec.id));
    }
  }

  return {
    recommendations,
    executableStepCount,
    manualRecommendationCount,
    issues,
  };
}
