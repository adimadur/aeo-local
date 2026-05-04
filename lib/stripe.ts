import Stripe from "stripe";

const secretKey = process.env.STRIPE_SECRET_KEY;

if (!secretKey && process.env.NODE_ENV === "production") {
  throw new Error("STRIPE_SECRET_KEY is not set");
}

/**
 * Stripe SDK singleton.
 * In dev without a key this still instantiates with an empty string so imports don't crash;
 * any actual API call will fail loudly.
 */
export const stripe = new Stripe(secretKey ?? "", {
  // Pinned so library upgrades don't silently change request/response shapes.
  apiVersion: "2026-04-22.dahlia",
  typescript: true,
});

export function getAppUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL;
  if (!url) throw new Error("NEXT_PUBLIC_APP_URL is not set");
  return url.replace(/\/$/, "");
}
