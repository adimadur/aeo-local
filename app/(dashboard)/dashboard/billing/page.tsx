import Link from "next/link";
import { requireUser } from "@/lib/auth-guard";
import { prisma } from "@/lib/db";
import { BRAND_UNLOCK_AMOUNT_USD } from "@/lib/stripe-plans";

export const metadata = { title: "Billing — codepup.ai" };

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; need_payment?: string }>;
}) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const success = params.success;
  const needPayment = params.need_payment;

  // Pull every per-brand purchase + every unredeemed credit for this user.
  const [unlockedBrands, credits] = await Promise.all([
    prisma.brand.findMany({
      where: { userId: user.id, isUnlocked: true, isVisible: true },
      select: {
        id: true,
        name: true,
        domain: true,
        unlockedAt: true,
        stripePaymentIntentId: true,
      },
      orderBy: { unlockedAt: "desc" },
    }),
    prisma.brandUnlockCredit.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        createdAt: true,
        consumedAt: true,
        consumedByBrandId: true,
        stripePaymentIntentId: true,
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const unredeemedCredits = credits.filter((c) => c.consumedAt === null);

  return (
    <div className="mx-auto max-w-3xl px-8 py-10">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900">
          Billing
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          One-time purchases — ${BRAND_UNLOCK_AMOUNT_USD} per brand unlock.
        </p>
      </header>

      {success ? (
        <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-800">
          <p className="font-semibold">Payment received.</p>
          <p className="mt-0.5 text-xs text-emerald-700">
            It can take a few seconds for your unlock to appear. Refresh if you
            don&apos;t see the change.
          </p>
        </div>
      ) : null}

      {needPayment ? (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <p className="font-semibold">Payment needed to add another brand.</p>
          <p className="mt-0.5 text-xs text-amber-800">
            You&apos;ve reached your free brand limit. Purchase a new-brand credit, then come back to onboarding.
          </p>
          <Link
            href="/pricing"
            className="mt-3 inline-flex items-center rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Go to pricing
          </Link>
        </div>
      ) : null}

      {/* Account row */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
          Account
        </p>
        <p className="mt-2 text-sm text-zinc-700">{user.email}</p>
      </div>

      {/* Unredeemed credits */}
      {unredeemedCredits.length > 0 ? (
        <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-700">
            Unredeemed brand credits
          </p>
          <p className="mt-2 text-sm text-amber-900">
            You have <span className="font-semibold">{unredeemedCredits.length}</span> unused
            brand credit{unredeemedCredits.length !== 1 ? "s" : ""}. Each one
            unlocks one new brand at creation.
          </p>
          <Link
            href="/onboarding?credited=1"
            className="mt-3 inline-flex items-center rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Redeem now — add a brand
          </Link>
        </div>
      ) : null}

      {/* Unlocked brands */}
      <div className="mt-6 rounded-2xl border border-zinc-200 bg-white">
        <div className="border-b border-zinc-100 px-5 py-4">
          <p className="text-sm font-semibold text-zinc-900">Unlocked brands</p>
          <p className="text-xs text-zinc-500">
            {unlockedBrands.length === 0
              ? "No brands unlocked yet."
              : `${unlockedBrands.length} brand${unlockedBrands.length !== 1 ? "s" : ""} unlocked.`}
          </p>
        </div>
        {unlockedBrands.length > 0 && (
          <ul className="divide-y divide-zinc-100">
            {unlockedBrands.map((b) => (
              <li
                key={b.id}
                className="flex items-center justify-between px-5 py-4"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={`https://www.google.com/s2/favicons?domain=${b.domain}&sz=64`}
                    alt=""
                    width={24}
                    height={24}
                    className="rounded-md"
                  />
                  <div>
                    <p className="text-sm font-medium text-zinc-900">{b.name}</p>
                    <p className="text-xs text-zinc-500">
                      Unlocked{" "}
                      {b.unlockedAt
                        ? new Date(b.unlockedAt).toLocaleDateString()
                        : "—"}
                    </p>
                  </div>
                </div>
                <Link
                  href={`/dashboard/${b.id}`}
                  className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Open →
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Purchase history */}
      <div className="mt-6 rounded-2xl border border-zinc-200 bg-white">
        <div className="border-b border-zinc-100 px-5 py-4">
          <p className="text-sm font-semibold text-zinc-900">Purchase history</p>
          <p className="text-xs text-zinc-500">
            Stripe-issued payment intents linked to your account.
          </p>
        </div>
        {unlockedBrands.length === 0 && credits.length === 0 ? (
          <p className="px-5 py-6 text-sm text-zinc-500">
            No purchases yet. <Link href="/pricing" className="underline">View pricing</Link>.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {unlockedBrands
              .filter((b) => b.stripePaymentIntentId)
              .map((b) => (
                <li
                  key={`brand-${b.id}`}
                  className="flex items-center justify-between px-5 py-3 text-xs"
                >
                  <span className="text-zinc-700">
                    Brand unlock — {b.name}
                  </span>
                  <span className="font-mono text-zinc-400">
                    {b.stripePaymentIntentId}
                  </span>
                </li>
              ))}
            {credits.map((c) => (
              <li
                key={`credit-${c.id}`}
                className="flex items-center justify-between px-5 py-3 text-xs"
              >
                <span className="text-zinc-700">
                  New-brand credit{" "}
                  {c.consumedAt ? (
                    <span className="ml-1 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-500">
                      redeemed
                    </span>
                  ) : (
                    <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-700">
                      unredeemed
                    </span>
                  )}
                </span>
                <span className="font-mono text-zinc-400">
                  {c.stripePaymentIntentId}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-8 text-xs text-zinc-500">
        Each purchase is a one-time charge. There are no recurring
        subscriptions or auto-renewals.
      </p>
    </div>
  );
}
