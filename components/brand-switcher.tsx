"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BRAND_UNLOCK_PRICE_USD } from "@/lib/brand-access";

interface Brand {
  id: string;
  name: string;
  domain: string;
  isUnlocked: boolean;
}

interface BrandSwitcherProps {
  brands: Brand[];
  activeBrandId?: string;
  canCreateAnotherBrand: boolean;
}

export function BrandSwitcher({
  brands,
  activeBrandId,
  canCreateAnotherBrand,
}: BrandSwitcherProps) {
  const router = useRouter();
  const [visibleBrands, setVisibleBrands] = useState(brands);
  const effectiveActiveBrandId = visibleBrands.some((b) => b.id === activeBrandId)
    ? activeBrandId
    : undefined;
  const activeBrand =
    visibleBrands.find((b) => b.id === effectiveActiveBrandId) ?? visibleBrands[0];
  const [busy, setBusy] = useState(false);
  const [deletingBrandId, setDeletingBrandId] = useState<string | null>(null);
  // Control open state explicitly so we can close the menu BEFORE navigating.
  // Otherwise the dropdown's body-level `pointer-events: none` lock survives
  // the soft navigation and locks the whole UI until refresh.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setVisibleBrands(brands);
  }, [brands]);

  async function handleAddBrand(e: React.MouseEvent) {
    e.preventDefault();
    if (busy) return;

    // Close the menu first — gives the dropdown a tick to clean up its
    // scroll-lock + pointer-events overlay before we navigate or redirect.
    setOpen(false);

    if (canCreateAnotherBrand) {
      router.push("/onboarding?add=true");
      return;
    }

    // Free user past FREE_BRAND_LIMIT and no credit → must pay first.
    setBusy(true);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "new_brand" }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        alert(data.error ?? "Could not start checkout");
        setBusy(false);
      }
    } catch (err) {
      console.error(err);
      alert("Could not start checkout");
      setBusy(false);
    }
  }

  async function handleDeleteBrand(brandId: string) {
    if (deletingBrandId || busy) return;
    const target = visibleBrands.find((b) => b.id === brandId);
    if (!target) return;

    const confirmed = window.confirm(
      `Delete brand "${target.name}"? This will hide it from your dashboard.`,
    );
    if (!confirmed) return;

    setDeletingBrandId(brandId);
    try {
      const res = await fetch(`/api/brands/${brandId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error ?? "Could not delete brand");
        setDeletingBrandId(null);
        return;
      }

      const nextBrands = visibleBrands.filter((b) => b.id !== brandId);
      setVisibleBrands(nextBrands);
      setOpen(false);

      if (brandId === effectiveActiveBrandId) {
        const fallbackBrandId = nextBrands[0]?.id;
        if (fallbackBrandId) {
          router.push(`/dashboard/${fallbackBrandId}`);
        } else {
          router.push("/onboarding");
        }
      } else {
        router.refresh();
      }
    } catch (err) {
      console.error(err);
      alert("Could not delete brand");
    } finally {
      setDeletingBrandId(null);
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-300">
        {activeBrand ? (
          <img
            src={`https://www.google.com/s2/favicons?domain=${activeBrand.domain}&sz=64`}
            alt=""
            width={24}
            height={24}
            className="shrink-0 rounded-md"
          />
        ) : (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-[10px] font-semibold uppercase text-white">
            ?
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-medium text-zinc-900">
              {activeBrand ? activeBrand.name : "Select brand"}
            </span>
            {activeBrand && !activeBrand.isUnlocked && <LockBadge />}
          </span>
          {activeBrand && (
            <span className="truncate text-xs text-zinc-500">
              {activeBrand.domain}
            </span>
          )}
        </span>
        <svg
          className="h-3.5 w-3.5 shrink-0 text-zinc-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M8 9l4-4 4 4m0 6l-4 4-4-4"
          />
        </svg>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="bottom"
        align="start"
        sideOffset={4}
        className="w-64 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg"
      >
        {visibleBrands.map((brand) => (
          <div
            key={brand.id}
            className="flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm transition-colors hover:bg-zinc-100"
          >
            <Link
              href={`/dashboard/${brand.id}`}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 py-1"
            >
              <img
                src={`https://www.google.com/s2/favicons?domain=${brand.domain}&sz=64`}
                alt=""
                width={24}
                height={24}
                className="shrink-0 rounded-md"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1.5">
                  <span className="truncate font-medium text-zinc-900">
                    {brand.name}
                  </span>
                  {!brand.isUnlocked && <LockBadge />}
                </span>
                <span className="truncate text-xs text-zinc-500">
                  {brand.domain}
                </span>
              </span>
              {brand.id === effectiveActiveBrandId && (
                <svg
                  className="ml-auto h-4 w-4 shrink-0 text-zinc-900"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              )}
            </Link>
            <button
              type="button"
              onClick={() => handleDeleteBrand(brand.id)}
              disabled={busy || deletingBrandId === brand.id}
              aria-label={`Delete ${brand.name}`}
              title="Delete brand"
              className="rounded-md px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 disabled:opacity-50"
            >
              {deletingBrandId === brand.id ? "..." : "Delete"}
            </button>
          </div>
        ))}
        <DropdownMenuSeparator className="my-1 border-zinc-100" />
        <button
          type="button"
          onClick={handleAddBrand}
          disabled={busy}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-600 transition-colors hover:bg-zinc-100 disabled:opacity-50"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-dashed border-zinc-300 text-zinc-400">
            <svg
              className="h-3.5 w-3.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 4v16m8-8H4"
              />
            </svg>
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-medium">
              {busy ? "Opening checkout…" : "Add new brand"}
            </span>
            {!canCreateAnotherBrand && (
              <span className="text-xs text-zinc-500">
                ${BRAND_UNLOCK_PRICE_USD} one-time
              </span>
            )}
          </span>
        </button>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LockBadge() {
  return (
    <span
      title="Locked — pay $29 to unlock"
      className="inline-flex shrink-0 items-center rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
    >
      <svg
        className="mr-0.5 h-2.5 w-2.5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2.5}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
        />
      </svg>
      LOCKED
    </span>
  );
}
