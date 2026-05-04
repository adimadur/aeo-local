"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { label: "Visibility", path: "" },
  { label: "Prompts", path: "prompts" },
  { label: "Sentiment", path: "sentiment" },
  { label: "Citations", path: "citations" },
  { label: "Insights", path: "insights" },
];

export function TabNav({ brandId }: { brandId: string }) {
  const pathname = usePathname();

  return (
    <div className="flex items-center gap-1 border-b border-zinc-200">
      {TABS.map((tab) => {
        const href = tab.path
          ? `/dashboard/${brandId}/${tab.path}`
          : `/dashboard/${brandId}`;
        const isActive =
          tab.path === ""
            ? pathname === `/dashboard/${brandId}`
            : pathname.startsWith(`/dashboard/${brandId}/${tab.path}`);

        return (
          <Link
            key={tab.label}
            href={href}
            className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px ${
              isActive
                ? "border-zinc-900 text-zinc-900"
                : "border-transparent text-zinc-400 hover:text-zinc-600"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
