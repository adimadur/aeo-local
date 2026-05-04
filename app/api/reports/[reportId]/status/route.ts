// app/api/reports/[reportId]/status/route.ts
//
// Cheap poll target for the report-detail "Generating…" view. Returns the
// lifecycle state of a report without any of its data payload, so a client
// polling every ~3s stays well under any rate ceiling.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-guard";
import { sweepOrphanedRuns } from "@/lib/run-lifecycle";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ reportId: string }> },
) {
  const { reportId } = await params;
  const authedUser = await getAuthedUser();
  if (!authedUser) return Response.json({ error: "Unauthorized" }, { status: 401 });

  // Self-heal orphaned runs: if this row is status="running" but hasn't
  // been heartbeat'd in >6 min, the Vercel function that owned the run
  // died before it could flip the row to "failed". Sweep flips it here so
  // the poller sees the terminal state on the next read instead of
  // spinning forever on a dead row.
  await sweepOrphanedRuns({ reportId });

  const report = await prisma.report.findFirst({
    where: {
      id: reportId,
      brand: { userId: authedUser.id },
    },
    select: {
      id: true,
      status: true,
      isPartial: true,
      startedAt: true,
      updatedAt: true,
      failureReason: true,
    },
  });

  if (!report) return Response.json({ error: "Not found" }, { status: 404 });

  return Response.json(
    {
      id: report.id,
      status: report.status,
      isPartial: report.isPartial,
      startedAt: report.startedAt.toISOString(),
      updatedAt: report.updatedAt.toISOString(),
      failureReason: report.failureReason,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
