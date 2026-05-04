import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/onboarding(.*)",
]);

const isAuthPage = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);

/**
 * Default security headers applied to every response.
 *
 * X-Frame-Options: prevents clickjacking by disallowing iframes
 * X-Content-Type-Options: disables MIME-type sniffing
 * Referrer-Policy: only send origin on cross-origin navigations
 * Permissions-Policy: disable sensitive browser APIs we don't use
 *
 * NOTE: A full CSP is intentionally NOT set here. Adding one that's too
 * strict breaks Stripe.js, Clerk, and Next.js inline scripts. When we're
 * ready we'll add one per-route with nonces.
 */
function applySecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(self 'https://js.stripe.com')",
  );
  return res;
}

export default clerkMiddleware(async (auth, req) => {
  const { userId } = await auth();

  // Signed-in users hitting the landing or auth pages go to onboarding.
  // The dashboard layout redirects them to their dashboard if they're past onboarding.
  if (userId && (req.nextUrl.pathname === "/" || isAuthPage(req))) {
    return applySecurityHeaders(
      NextResponse.redirect(new URL("/onboarding", req.url)),
    );
  }

  if (isProtectedRoute(req)) {
    await auth.protect();
  }

  return applySecurityHeaders(NextResponse.next());
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
