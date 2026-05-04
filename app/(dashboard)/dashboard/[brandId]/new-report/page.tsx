import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireBrandAccess } from "@/lib/auth-guard";
import { sweepOrphanedRuns } from "@/lib/run-lifecycle";
import { NewReportClient } from "./client";

export default async function NewReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ brandId: string }>;
  searchParams: Promise<{ resume?: string; autostart?: string }>;
}) {
  const { brandId } = await params;
  const { resume, autostart } = await searchParams;
  // 404s if the caller doesn't own this brand — don't leak existence.
  const { brand } = await requireBrandAccess(brandId);

  // If a run is already in flight for this brand, send the user straight to
  // its detail page. That page renders the "Generating…" view and polls for
  // completion. Without this redirect a user could kick off the new-report
  // client, hit /api/report, and get a 409 — confusing.
  //
  // EXCEPTION: when ?autostart=1 is set (user came from onboarding), skip
  // the redirect. This page IS the one that just created the running row,
  // and a subsequent re-render (triggered by the run_started Server Action
  // busting the layout cache) would otherwise bounce the user away from
  // their own in-progress SSE stream.
  if (autostart !== "1") {
    // Sweep orphaned running rows first — otherwise a Vercel-killed previous
    // run would redirect the user to a dead detail page forever.
    await sweepOrphanedRuns({ brandId });
    const runningReport = await prisma.report.findFirst({
      where: { brandId, status: "running" },
      select: { id: true },
    });
    if (runningReport) {
      redirect(`/dashboard/${brandId}/reports/${runningReport.id}`);
    }
  }

  // Validate the resume target — must be a partial report on this brand.
  // Accept `status: "complete"` (fresh continuation) OR `status: "running"`
  // (the page is being re-rendered mid-continuation because the client fired
  // revalidateBrandCache on run_started; the row we're continuing has
  // already flipped to running). Reject `"failed"` — those should be
  // restarted fresh, not continued.
  let continueReportId: string | undefined;
  if (resume) {
    const partial = await prisma.report.findFirst({
      where: {
        id: resume,
        brandId,
        isPartial: true,
        status: { in: ["complete", "running"] },
      },
      select: { id: true },
    });
    if (!partial) notFound();
    continueReportId = partial.id;
  }

  // Credit gates full runs (and continuations). Without a credit only the
  // 5-prompt preview is offered.
  const [unredeemedCredits, fullReport] = await Promise.all([
    prisma.brandReportCredit.count({
      where: { brandId, consumedAt: null },
    }),
    prisma.report.findFirst({
      where: { brandId, isPartial: false, status: "complete" },
      select: { id: true },
    }),
  ]);

  // Block re-runs: if a full report already exists and this isn't a
  // continuation of a partial, prevent starting another run.
  const isRerunBlocked = !!fullReport && !continueReportId;

  return (
    <NewReportClient
      brand={{ id: brand.id, url: brand.url, name: brand.name, domain: brand.domain }}
      continueReportId={continueReportId}
      isLocked={!brand.isUnlocked}
      hasRunCredit={unredeemedCredits > 0}
      autostart={autostart === "1"}
      isRerunBlocked={isRerunBlocked}
    />
  );
}
