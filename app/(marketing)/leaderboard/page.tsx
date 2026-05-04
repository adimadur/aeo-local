import Link from "next/link";
import { prisma } from "@/lib/db";
import { LeaderboardClient } from "./leaderboard-client";

const ink = "#0a0a0a";
const muted = "#737373";
const line = "#e7e5e4";
const paper = "#fafaf9";
const violet = "#d97757";

export default async function LeaderboardPage() {
  const reports = await prisma.report.findMany({
    where: { status: "complete" },
    orderBy: { updatedAt: "desc" },
    include: {
      brand: {
        select: {
          id: true,
          name: true,
          country: true,
          industry: true,
        },
      },
    },
  });

  const entries = reports.map((report) => ({
      brandId: report.brand.id,
      brand: report.brand.name,
      country: report.brand.country || "Unknown",
      industry: report.brand.industry || "Unknown",
      overallScore: report.overallScore,
      citationRate: report.citationRate,
      reportUpdatedAt: report.updatedAt.toISOString(),
    }));

  const dedupedByBrandName = new Map<string, (typeof entries)[number]>();
  for (const entry of entries) {
    const key = entry.brand.trim().toLowerCase();
    const existing = dedupedByBrandName.get(key);
    if (!existing) {
      dedupedByBrandName.set(key, entry);
      continue;
    }
    if (entry.overallScore > existing.overallScore) {
      dedupedByBrandName.set(key, entry);
      continue;
    }
    if (
      entry.overallScore === existing.overallScore &&
      new Date(entry.reportUpdatedAt).getTime() > new Date(existing.reportUpdatedAt).getTime()
    ) {
      dedupedByBrandName.set(key, entry);
    }
  }

  const rankedEntries = Array.from(dedupedByBrandName.values()).sort(
    (a, b) => b.overallScore - a.overallScore,
  );

  return (
    <main
      className="min-h-screen flex flex-col"
      style={{
        fontFamily: '"DM Sans", system-ui, sans-serif',
        backgroundColor: "#fff",
        color: ink,
      }}
    >
      <nav
        className="sticky top-0 z-50 backdrop-blur-md border-b"
        style={{ backgroundColor: "rgba(255,255,255,0.78)", borderColor: line }}
      >
        <div className="mx-auto w-full max-w-[1180px] px-6 flex items-center justify-between h-[60px]">
          <Link href="/" className="flex items-center gap-2">
            <div className="relative h-7 w-7">
              <div className="absolute inset-0 rounded-[7px]" style={{ backgroundColor: ink }} />
              <div className="absolute inset-[5px] rounded-[3px]" style={{ backgroundColor: violet }} />
            </div>
            <span className="text-[15px] tracking-tight" style={{ color: ink, fontWeight: 600, letterSpacing: "-0.02em" }}>
              codepup<span style={{ color: violet }}>.</span>ai
            </span>
          </Link>
          <div className="hidden md:flex items-center gap-7 text-[13.5px] text-neutral-600">
            <Link href="/" className="hover:text-neutral-900 transition-colors">Home</Link>
            <Link href="/leaderboard" className="hover:text-neutral-900 transition-colors" style={{ color: ink }}>Leaderboard</Link>
            <Link href="/pricing" className="hover:text-neutral-900 transition-colors">Pricing</Link>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/sign-in" className="hidden sm:inline-flex items-center px-3 h-8 text-[13.5px] text-neutral-700 hover:text-neutral-900 transition-colors">
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex items-center h-8 px-3.5 rounded-[7px] text-[13.5px] font-medium text-white transition-all hover:opacity-90"
              style={{
                background: `linear-gradient(180deg, ${violet} 0%, #b85f3f 100%)`,
                boxShadow: "0 1px 0 rgba(255,255,255,0.2) inset, 0 1px 2px rgba(217,119,87,0.4)",
              }}
            >
              Sign up
            </Link>
          </div>
        </div>
      </nav>

      <div className="flex-1">
        <LeaderboardClient entries={rankedEntries} />
      </div>

      <footer className="border-t py-8" style={{ borderColor: line, backgroundColor: paper }}>
        <div className="mx-auto w-full max-w-[1180px] px-6">
          <p className="text-[12px]" style={{ color: muted }}>
            © 2026 codepup.ai · Real-time leaderboard from generated reports.
          </p>
        </div>
      </footer>
    </main>
  );
}
