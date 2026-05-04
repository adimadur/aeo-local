/**
 * One-time payment configuration.
 *
 * The platform sells a single SKU: "Unlock a brand" — $29 one-time.
 * The Stripe Price ID lives in env so test/live use the same code path.
 *
 * Used by:
 *   - /api/stripe/checkout (the one and only line item)
 *   - UI (price display, fallback if env missing)
 */

export const BRAND_UNLOCK_PRICE_ID =
  process.env.NEXT_PUBLIC_STRIPE_PRICE_BRAND_UNLOCK ?? "";

export const BRAND_UNLOCK_AMOUNT_USD = 29;
export const BRAND_UNLOCK_DISPLAY_PRICE = `$${BRAND_UNLOCK_AMOUNT_USD}`;

export type CheckoutIntent = "unlock_brand" | "new_brand";

export function assertPriceConfigured() {
  if (!BRAND_UNLOCK_PRICE_ID) {
    throw new Error(
      "NEXT_PUBLIC_STRIPE_PRICE_BRAND_UNLOCK is not set — create a one-time $29 Price in Stripe and add the ID to env.",
    );
  }
}
