import type { TechnicalAudit, PageSignals } from "@/lib/types";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";

interface Props {
  audit: TechnicalAudit;
  variant?: "full" | "compact";
}

function StatusDot({ ok }: { ok: boolean }) {
  return (
    <span
      className={[
        "inline-block h-2 w-2 shrink-0 rounded-full",
        ok ? "bg-emerald-500" : "bg-red-500",
      ].join(" ")}
      aria-hidden
    />
  );
}

function Row({
  ok,
  label,
  detail,
}: {
  ok: boolean;
  label: string;
  detail?: string | null;
}) {
  return (
    <div className="flex items-start gap-2.5 py-1.5">
      <StatusDot ok={ok} />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-zinc-800">{label}</p>
        {detail && (
          <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">
            {detail}
          </p>
        )}
      </div>
    </div>
  );
}

// ─── Aggregates over per-page signals ───────────────────────────────────────

function summarizePages(pages: PageSignals[] = []) {
  if (!pages.length) return null;
  const n = pages.length;
  return {
    total: n,
    metaInRange: pages.filter((p) => p.metaDescription.inRange).length,
    metaPresent: pages.filter((p) => p.metaDescription.present).length,
    canonical: pages.filter((p) => p.canonical.present).length,
    ogComplete: pages.filter((p) => p.openGraph.complete).length,
    h1Ok: pages.filter((p) => p.h1Count === 1).length,
    ssrGood: pages.filter((p) => p.ssrScore >= 0.75).length,
    ssrAverage:
      pages.reduce((sum, p) => sum + p.ssrScore, 0) / n || 0,
  };
}

// ─── Schema helpers (use new `nodes[].missingRequired`) ────────────────────

function countCompleteSchema(
  audit: TechnicalAudit,
  urlPattern: RegExp,
  typeMatch: (t: string) => boolean,
): { complete: number; total: number; missing: Set<string> } {
  const snaps = audit.schema.filter((s) => urlPattern.test(s.url));
  const missing = new Set<string>();
  let complete = 0;
  for (const snap of snaps) {
    const rich = (snap.nodes ?? []).filter((n) => typeMatch(n.type));
    if (rich.length === 0) continue;
    const hasComplete = rich.some((n) => n.missingRequired.length === 0);
    if (hasComplete) {
      complete++;
    } else {
      rich.forEach((n) => n.missingRequired.forEach((f) => missing.add(f)));
    }
  }
  return { complete, total: snaps.length, missing };
}

// ─── Panel ──────────────────────────────────────────────────────────────────

export function TechnicalSignalsPanel({ audit, variant = "full" }: Props) {
  const compact = variant === "compact";

  // AI crawler groups
  const botGroups: { label: string; bots: string[] }[] = [
    { label: "ChatGPT", bots: ["GPTBot", "ChatGPT-User"] },
    { label: "Claude", bots: ["ClaudeBot", "anthropic-ai"] },
    { label: "Perplexity", bots: ["PerplexityBot", "Perplexity-User"] },
    { label: "Google", bots: ["Google-Extended"] },
    { label: "Other AI", bots: ["CCBot", "cohere-ai", "Bytespider", "Meta-ExternalAgent"] },
  ];
  const botAccessByName = new Map(audit.robots.access.map((a) => [a.bot, a]));

  // Schema: use new `nodes[]` when present; fall back to old `types[]` for
  // legacy saved reports.
  const homepageSchema = audit.schema[0];
  const hasOrgNode =
    homepageSchema?.nodes?.some(
      (n) => n.type === "Organization" && n.missingRequired.length === 0,
    ) ??
    homepageSchema?.types?.includes("Organization") ??
    false;
  const orgSnap = countCompleteSchema(
    audit,
    /^https?:\/\/[^/]+\/?$/,
    (t) => t === "Organization",
  );
  const productSnap = countCompleteSchema(
    audit,
    /\/products?\//,
    (t) => t === "Product" || t === "ProductGroup",
  );
  const collectionSnap = countCompleteSchema(
    audit,
    /\/collections?\//,
    (t) => t === "BreadcrumbList",
  );

  const stale = audit.freshnessDays !== null && audit.freshnessDays > 120;

  // Per-page aggregates (new Wave 1 signals)
  const pageAgg = summarizePages(audit.pages);

  // Platform context (new Wave 1 signal)
  const plat = audit.platformContext;

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-zinc-800">
          Technical AI-SEO Signals
        </h2>
        <p className="text-[10px] uppercase tracking-wide text-zinc-400">
          checked {new Date(audit.checkedAt).toISOString().slice(0, 10)}
          {pageAgg && ` · ${pageAgg.total} pages sampled`}
          {plat && ` · theme: ${plat.themeFamily}`}
        </p>
      </div>

      <div
        className={[
          "grid gap-x-6 gap-y-1",
          compact
            ? "grid-cols-1 md:grid-cols-2"
            : "grid-cols-1 md:grid-cols-3",
        ].join(" ")}
      >
        {/* ─── AI crawler access ─── */}
        <div>
          <HoverCard>
            <HoverCardTrigger className="mb-2 inline-block cursor-help text-[10px] font-semibold uppercase tracking-wide text-zinc-400 underline underline-offset-4 decoration-zinc-300">
              AI crawler access
            </HoverCardTrigger>
            <HoverCardContent className="w-64">
              <p className="text-xs text-zinc-700">Checks if your site is accessible to AI</p>
            </HoverCardContent>
          </HoverCard>
          {botGroups.map((g) => {
            const states = g.bots
              .map((b) => botAccessByName.get(b))
              .filter((s): s is NonNullable<typeof s> => !!s);
            const allAllowed = states.every((s) => s.allowed);
            const detail = allAllowed
              ? `${g.bots.join(", ")}`
              : states
                  .filter((s) => !s.allowed)
                  .map((s) => `${s.bot} blocked`)
                  .join(", ");
            return (
              <Row
                key={g.label}
                ok={allAllowed}
                label={g.label}
                detail={detail}
              />
            );
          })}
          <Row
            ok={audit.robots.fetched}
            label="robots.txt"
            detail={
              audit.robots.fetched ? "fetched OK" : "not found / unreachable"
            }
          />
        </div>

        {/* ─── AI optimization + freshness ─── */}
        <div>
          <HoverCard>
            <HoverCardTrigger className="mb-2 inline-block cursor-help text-[10px] font-semibold uppercase tracking-wide text-zinc-400 underline underline-offset-4 decoration-zinc-300">
              AI optimization
            </HoverCardTrigger>
            <HoverCardContent className="w-64">
              <p className="text-xs text-zinc-700">Checks if your content is optimised for AI</p>
            </HoverCardContent>
          </HoverCard>
          <Row
            ok={audit.llmsTxt.present}
            label="llms.txt"
            detail={
              audit.llmsTxt.present
                ? `${audit.llmsTxt.bytes} bytes`
                : "missing — add one with your top pages"
            }
          />
          <Row
            ok={!stale && audit.freshnessDays !== null}
            label="Content freshness"
            detail={
              audit.freshnessDays === null
                ? "no lastmod in sitemap"
                : `newest page is ${audit.freshnessDays}d old${stale ? " — stale" : ""}`
            }
          />
          {audit.aboutPageHeadings && (
            <Row
              ok={
                audit.aboutPageHeadings.h1 >= 1 &&
                audit.aboutPageHeadings.h2 >= 2
              }
              label="About-page structure"
              detail={`H1: ${audit.aboutPageHeadings.h1}, H2: ${audit.aboutPageHeadings.h2}, H3: ${audit.aboutPageHeadings.h3}`}
            />
          )}
          {plat && plat.seoAppsDetected.length > 0 && (
            <Row
              ok
              label="SEO app detected"
              detail={plat.seoAppsDetected.join(", ")}
            />
          )}
          {plat?.duplicateSchemaRisk && (
            <Row
              ok={false}
              label="Duplicate schema risk"
              detail="Multiple Product schemas detected on a sampled page — app + theme may both inject"
            />
          )}
        </div>

        {/* ─── Schema (completeness-aware) ─── */}
        <div className={compact ? "md:col-span-2" : ""}>
          <HoverCard>
            <HoverCardTrigger className="mb-2 inline-block cursor-help text-[10px] font-semibold uppercase tracking-wide text-zinc-400 underline underline-offset-4 decoration-zinc-300">
              JSON-LD schema
            </HoverCardTrigger>
            <HoverCardContent className="w-64">
              <p className="text-xs text-zinc-700">Checks if your site structure is understood by AI</p>
            </HoverCardContent>
          </HoverCard>
          <Row
            ok={hasOrgNode}
            label="Organization (homepage)"
            detail={
              homepageSchema
                ? (homepageSchema.nodes ?? [])
                    .map((n) => n.type)
                    .join(", ") || "none"
                : "homepage not sampled"
            }
          />
          <Row
            ok={productSnap.complete === productSnap.total && productSnap.total > 0}
            label="Product schema coverage"
            detail={
              productSnap.total === 0
                ? "no product pages sampled"
                : `${productSnap.complete}/${productSnap.total} complete${
                    productSnap.missing.size > 0
                      ? ` · missing: ${[...productSnap.missing].join(", ")}`
                      : ""
                  }`
            }
          />
          <Row
            ok={collectionSnap.complete > 0}
            label="Breadcrumb (collections)"
            detail={
              collectionSnap.total === 0
                ? "no collection pages sampled"
                : `${collectionSnap.complete}/${collectionSnap.total} with BreadcrumbList`
            }
          />
        </div>

        {/* ─── Per-page signals (new Wave 1) ─── */}
        {pageAgg && (
          <div className={compact ? "md:col-span-2" : "md:col-span-3"}>
          <HoverCard>
            <HoverCardTrigger className="mb-2 mt-4 inline-block cursor-help border-t border-zinc-100 pt-4 text-[10px] font-semibold uppercase tracking-wide text-zinc-400 underline underline-offset-4 decoration-zinc-300">
              Per-page signals ({pageAgg.total} pages sampled)
            </HoverCardTrigger>
            <HoverCardContent className="w-64">
              <p className="text-xs text-zinc-700">Analyses page-level SEO signals</p>
            </HoverCardContent>
          </HoverCard>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 md:grid-cols-3">
              <Row
                ok={pageAgg.metaInRange === pageAgg.total}
                label="Meta description"
                detail={`${pageAgg.metaInRange}/${pageAgg.total} in 50–160 char range (${pageAgg.metaPresent} present)`}
              />
              <Row
                ok={pageAgg.canonical === pageAgg.total}
                label="Canonical tag"
                detail={`${pageAgg.canonical}/${pageAgg.total} pages`}
              />
              <Row
                ok={pageAgg.ogComplete === pageAgg.total}
                label="Open Graph (og:title+desc+image)"
                detail={`${pageAgg.ogComplete}/${pageAgg.total} complete`}
              />
              <Row
                ok={pageAgg.h1Ok === pageAgg.total}
                label="H1 tag (exactly one)"
                detail={`${pageAgg.h1Ok}/${pageAgg.total} pages`}
              />
              <Row
                ok={pageAgg.ssrAverage >= 0.75}
                label="Server-side rendered content"
                detail={`${pageAgg.ssrGood}/${pageAgg.total} fully SSR · avg score ${pageAgg.ssrAverage.toFixed(
                  2,
                )}`}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
