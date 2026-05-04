"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { BrandSwitcher } from "@/components/brand-switcher";

export interface SidebarBrand {
  id: string;
  name: string;
  domain: string;
  isUnlocked: boolean;
}

interface SidebarProps {
  brands: SidebarBrand[];
  activeBrandId?: string;
  canCreateAnotherBrand: boolean;
}

interface NavItem {
  label: string;
  path: string;
  description: string;
  icon: React.ReactNode;
}

function NavLink({
  item,
  brandId,
}: {
  item: NavItem;
  brandId: string | undefined;
}) {
  const pathname = usePathname();
  const href = brandId ? (item.path ? `/dashboard/${brandId}/${item.path}` : `/dashboard/${brandId}`) : "#";
  const isActive = item.path === ""
    ? pathname === `/dashboard/${brandId}`
    : pathname.startsWith(`/dashboard/${brandId}/${item.path}`);

  return (
    <Link
      href={href}
      aria-label={`${item.label}: ${item.description}`}
      className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150 ${
        isActive
          ? "bg-zinc-900 text-white shadow-sm"
          : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
      }`}
    >
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center ${
          isActive ? "text-white" : "text-zinc-400"
        }`}
      >
        {item.icon}
      </span>
      <span className="relative">
        <span>{item.label}</span>
        <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 hidden w-56 -translate-y-1/2 whitespace-normal rounded-lg border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium leading-snug text-zinc-700 shadow-md group-hover:block">
          {item.description}
        </span>
      </span>
    </Link>
  );
}

const analyticsNav: NavItem[] = [
  {
    label: "Overview",
    path: "",
    description: "See your brand's top GEO metrics and trend summary.",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
      </svg>
    ),
  },
  {
    label: "Answer Engine Insights",
    path: "insights",
    description: "View provider-wise performance and key insight breakdowns.",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
      </svg>
    ),
  },
  {
    label: "Prompt Volumes",
    path: "prompts",
    description: "Review prompt coverage and response volume by category.",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
      </svg>
    ),
  },
  {
    label: "Sentiment",
    path: "sentiment",
    description: "Track positive, neutral, and negative mention trends.",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    label: "Citations",
    path: "citations",
    description: "Analyze where and how often your brand gets cited.",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
      </svg>
    ),
  },
];

const reportsNav: NavItem[] = [
  {
    label: "Report History",
    path: "reports",
    description: "Open and compare your previous analysis runs.",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
    ),
  },
];

/**
 * Reserved /dashboard/:segment values that are not brand IDs.
 * Keep in sync with any top-level routes added under /dashboard/.
 */
const RESERVED_DASHBOARD_SEGMENTS = new Set(["billing"]);

function BillingLink({ activeBrandId }: { activeBrandId?: string }) {
  const pathname = usePathname();
  const isActive = pathname.startsWith("/dashboard/billing");
  const href = activeBrandId
    ? `/dashboard/billing?brandId=${encodeURIComponent(activeBrandId)}`
    : "/dashboard/billing";
  return (
    <Link
      href={href}
      aria-label="Billing: View purchases, credits, and billing activity."
      className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150 ${
        isActive
          ? "bg-zinc-900 text-white shadow-sm"
          : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
      }`}
    >
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center ${
          isActive ? "text-white" : "text-zinc-400"
        }`}
      >
        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
        </svg>
      </span>
      <span className="relative">
        <span>Billing</span>
        <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 hidden w-56 -translate-y-1/2 whitespace-normal rounded-lg border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium leading-snug text-zinc-700 shadow-md group-hover:block">
          View purchases, credits, and billing activity.
        </span>
      </span>
    </Link>
  );
}

export function AppSidebar({
  brands,
  activeBrandId: propBrandId,
  canCreateAnotherBrand,
}: SidebarProps) {
  const [isMounted, setIsMounted] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    setIsMounted(true);
  }, []);
  // Extract brandId from URL: /dashboard/[brandId]/...
  // Skip reserved non-brand segments (e.g. /dashboard/billing).
  const matched = pathname.match(/\/dashboard\/([^/]+)/)?.[1];
  const urlBrandId =
    matched && !RESERVED_DASHBOARD_SEGMENTS.has(matched) ? matched : undefined;
  const brandIdFromQuery = searchParams.get("brandId") ?? undefined;
  const validBrandIdFromQuery = brands.some((b) => b.id === brandIdFromQuery)
    ? brandIdFromQuery
    : undefined;
  const billingBrandId = pathname.startsWith("/dashboard/billing")
    ? validBrandIdFromQuery
    : undefined;
  const activeBrandId = propBrandId || urlBrandId || billingBrandId || brands[0]?.id;
  return (
    <aside
      className="z-30 flex h-[100dvh] w-[260px] shrink-0 flex-col border-r border-zinc-200 bg-white"
      style={{ position: "sticky", top: 0 }}
    >
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 py-5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900">
          <svg
            className="h-4 w-4 text-white"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M13 10V3L4 14h7v7l9-11h-7z"
            />
          </svg>
        </span>
        <span className="text-sm font-semibold tracking-tight text-zinc-900">
          codepup.ai
        </span>
      </div>

      {/* Brand Switcher */}
      <div className="px-3 pb-2">
        <BrandSwitcher
          brands={brands}
          activeBrandId={activeBrandId}
          canCreateAnotherBrand={canCreateAnotherBrand}
        />
      </div>

      {/* Separator */}
      <div className="mx-5 border-t border-zinc-100" />

      {/* Navigation */}
      <nav className="flex flex-1 flex-col gap-5 overflow-visible px-3 py-4">
        {/* Analytics section */}
        <div className="flex flex-col gap-0.5">
          <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
            Analytics
          </p>
          {analyticsNav.map((item) => (
            <NavLink key={item.path} item={item} brandId={activeBrandId} />
          ))}
        </div>

        {/* Reports section */}
        <div className="flex flex-col gap-0.5">
          <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
            Reports
          </p>
          {reportsNav.map((item) => (
            <NavLink key={item.path} item={item} brandId={activeBrandId} />
          ))}
        </div>

        {/* Account section */}
        <div className="flex flex-col gap-0.5">
          <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
            Account
          </p>
          <BillingLink activeBrandId={activeBrandId} />
        </div>
      </nav>

      {/* User button at bottom */}
      <div className="border-t border-zinc-100 px-5 py-4">
        <div className="flex items-center gap-3">
          {isMounted ? (
            <UserButton
              appearance={{
                elements: {
                  avatarBox: "h-8 w-8 rounded-lg",
                },
              }}
            />
          ) : (
            <span className="h-8 w-8 rounded-lg bg-zinc-200" aria-hidden="true" />
          )}
          <span className="text-sm font-medium text-zinc-700">Account</span>
        </div>
      </div>
    </aside>
  );
}
