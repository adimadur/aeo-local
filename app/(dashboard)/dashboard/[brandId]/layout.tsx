import { requireBrandAccess } from "@/lib/auth-guard";
import { prisma } from "@/lib/db";
import { sweepOrphanedRuns } from "@/lib/run-lifecycle";
import { BrandLimitsProvider } from "@/components/brand-limits-context";
import { RunInProgressBanner } from "@/components/run-in-progress-banner";

export default async function BrandLayout({
  params,
  children,
}: {
  params: Promise<{ brandId: string }>;
  children: React.ReactNode;
}) {
  const { brandId } = await params;
  const { brand, limits } = await requireBrandAccess(brandId);

  // Reap any orphaned "running" rows on this brand before deciding whether
  // to render the banner. Without this, a Vercel-killed run stays as
  // "running" in the DB and the banner shows a ticking elapsed counter
  // forever (even on a fresh page load, since the DB itself is the source
  // of truth the layout reads from).
  await sweepOrphanedRuns({ brandId });

  // Any in-flight run surfaces as a banner on every brand page so the user
  // doesn't lose track of it after navigating away from the running report.
  const runningReport = await prisma.report.findFirst({
    where: { brandId, status: "running" },
    select: { id: true, startedAt: true },
    orderBy: { startedAt: "desc" },
  });

  return (
    <BrandLimitsProvider
      brandId={brand.id}
      isUnlocked={brand.isUnlocked}
      limits={limits}
    >
      {runningReport && (
        <RunInProgressBanner
          reportId={runningReport.id}
          brandId={brand.id}
          startedAt={runningReport.startedAt.toISOString()}
        />
      )}
      {children}
    </BrandLimitsProvider>
  );
}
