/**
 * Fixed generation parameters for everyone.
 *
 * No more plan-based caps. Generation is always 5 categories × 5 prompts =
 * 25 questions, with 5 pages crawled. Gating happens at the *viewing* layer
 * (Brand.isUnlocked), not at the generation layer.
 */

export const CATEGORIES_COUNT = 5;
export const PROMPTS_PER_CATEGORY = 8;
export const TOTAL_PROMPTS = CATEGORIES_COUNT * PROMPTS_PER_CATEGORY; // 40
export const CRAWL_PAGES = 5;

/**
 * Preview runs (no BrandReportCredit) receive this many prompts — one per
 * category, sampled for diversity. Chosen over "first N from first category"
 * so the preview genuinely represents the paid report.
 */
export const PREVIEW_PROMPT_COUNT = 5;

/**
 * How many brands a user can create without paying. The 4th brand requires
 * a $29 BrandUnlockCredit purchase (intent="new_brand").
 */
export const FREE_BRAND_LIMIT = 3;

/**
 * Fixed industry taxonomy. Users pick one of these on onboarding; Claude is
 * instructed to map a brand to one of these labels rather than producing free
 * text. Keep this list short and stable — adding/removing entries affects
 * existing UI and downstream prompt generation.
 */
export const INDUSTRIES = [
  "Fashion & Apparel",
  "Health, Beauty & Wellness",
  "Food & Beverage",
  "Home & Furniture",
  "Electronics & Gadgets",
  "Sports, Fitness & Outdoors",
  "Software & SaaS",
  "Financial Services & Fintech",
  "Education & E-learning",
  "Travel & Hospitality",
] as const;

export type Industry = (typeof INDUSTRIES)[number];

export function isIndustry(value: unknown): value is Industry {
  return typeof value === "string" && (INDUSTRIES as readonly string[]).includes(value);
}
