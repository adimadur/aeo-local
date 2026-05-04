/**
 * Per-brand access model.
 *
 * Replaces the old user-level Free/Pro/Enterprise plan tiers. Generation is
 * unrestricted for everyone; only viewing/exporting is gated, per-brand:
 *
 *   - locked   = report exists but is blurred, no PDF export, no parameter detail
 *   - unlocked = full report, PDF export, all analytics
 *
 * A brand becomes unlocked when the user completes a one-time $29 Stripe
 * payment for that brand (see app/api/webhooks/stripe/route.ts).
 */

export interface BrandAccess {
  isUnlocked: boolean;
}

export interface BrandLimits {
  // -1 = unlimited / show all; 0 = hide all
  hiddenQuestionResults: number;     // how many question results redacted in report detail
  visiblePromptsInVolumes: number;   // how many prompts shown on Prompt Volumes (-1 = all)
  showRecommendations: number;       // how many recommendations shown (-1 = all)
  competitorsVisible: number;        // how many competitors shown (-1 = all)
  recentReportsVisible: number;      // how many reports shown on overview (-1 = all)

  canExportPDF: boolean;
  canRegenerate: boolean;
  showInsightsPage: boolean;
  showSentimentBreakdown: boolean;
  showCitationDetails: boolean;
  showPromptResponses: boolean;
  showCompetitorCitations: boolean;
}

export const LOCKED_LIMITS: BrandLimits = {
  hiddenQuestionResults: -1,
  visiblePromptsInVolumes: 3,
  showRecommendations: 3,
  competitorsVisible: 2,
  recentReportsVisible: 3,

  canExportPDF: false,
  canRegenerate: false,
  showInsightsPage: false,
  showSentimentBreakdown: false,
  showCitationDetails: false,
  showPromptResponses: false,
  showCompetitorCitations: false,
};

export const UNLOCKED_LIMITS: BrandLimits = {
  hiddenQuestionResults: 0,
  visiblePromptsInVolumes: -1,
  showRecommendations: -1,
  competitorsVisible: -1,
  recentReportsVisible: -1,

  canExportPDF: true,
  canRegenerate: true,
  showInsightsPage: true,
  showSentimentBreakdown: true,
  showCitationDetails: true,
  showPromptResponses: true,
  showCompetitorCitations: true,
};

export function getBrandLimits(isUnlocked: boolean): BrandLimits {
  return isUnlocked ? UNLOCKED_LIMITS : LOCKED_LIMITS;
}

export const BRAND_UNLOCK_PRICE_USD = 29;

export const UPGRADE_CTA = {
  title: "Unlock this brand",
  description: "Unlock the full report, all parameters, and PDF export for this brand.",
  buttonText: `Unlock — $${BRAND_UNLOCK_PRICE_USD}`,
  href: "/dashboard",
};
