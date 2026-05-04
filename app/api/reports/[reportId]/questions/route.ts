// app/api/reports/[reportId]/questions/route.ts
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-guard";

// GET /api/reports/[reportId]/questions
// Returns the list of questions that were run in this (possibly partial) report.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ reportId: string }> }
) {
  const { reportId } = await params;
  const authedUser = await getAuthedUser();
  if (!authedUser) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const report = await prisma.report.findFirst({
    where: {
      id: reportId,
      brand: { userId: authedUser.id },
    },
    select: { perQuestion: true },
  });

  if (!report) return Response.json({ error: "Not found" }, { status: 404 });

  // perQuestion is JSON array of { question: string, category: string, results: [...] }
  const questions = (report.perQuestion as { question: string; category: string }[])
    .map((q) => ({ question: q.question, category: q.category }));

  return Response.json({ questions });
}
