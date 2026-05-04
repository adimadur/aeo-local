"use client";

import { AppSidebar, type SidebarBrand } from "@/components/sidebar";

export function DashboardShell({
  brands,
  canCreateAnotherBrand,
  children,
}: {
  brands: SidebarBrand[];
  canCreateAnotherBrand: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[100dvh] bg-zinc-50/80">
      <AppSidebar
        brands={brands}
        canCreateAnotherBrand={canCreateAnotherBrand}
      />
      <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
        {children}
      </main>
    </div>
  );
}
