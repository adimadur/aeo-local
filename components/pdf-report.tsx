import { forwardRef } from "react";

interface Citation {
  url: string;
  domain: string;
  position: number;
  isTarget: boolean;
}

interface KeywordMatch {
  keyword: string;
  count: number;
  position: "early" | "mid" | "late";
}

interface ProviderResult {
  provider: string;
  mentioned: boolean;
  mentionType: "direct" | "contextual" | "none";
  mentionPosition: "early" | "mid" | "late" | "none";
  sentiment: "positive" | "neutral" | "negative" | "none";
  keywords: KeywordMatch[];
  citations: Citation[];
  answer: string;
  score: number;
}

interface QuestionResult {
  question: string;
  category: string;
  results: ProviderResult[];
}

interface GEOReport {
  url: string;
  siteName: string;
  overallScore: number;
  mentionRate: number;
  citationRate: number;
  avgMentionPosition: "early" | "mid" | "late" | "none";
  sentimentBreakdown: { positive: number; neutral: number; negative: number };
  perLLM: {
    provider: string;
    score: number;
    mentionCount: number;
    citationCount: number;
    avgPosition: "early" | "mid" | "late" | "none";
  }[];
  perQuestion: QuestionResult[];
  competitors: { name: string; mentionCount: number; citationCount: number }[];
  recommendations: (
    | string
    | {
        id: string;
        title: string;
        severity: "P0" | "P1" | "P2";
        category: "technical" | "content" | "visibility" | "authority";
        evidence: string;
        action: string;
      }
  )[];
  technicalAudit?: {
    checkedAt: string;
    robots: {
      fetched: boolean;
      access: { bot: string; allowed: boolean }[];
    };
    llmsTxt: { present: boolean; bytes: number; url: string };
    schema: { url: string; types: string[] }[];
    sitemapLastmod: string | null;
    freshnessDays: number | null;
  };
}

const PROVIDER_LABELS: Record<string, string> = {
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  perplexity: "Perplexity",
};

function getScoreColor(score: number): string {
  if (score >= 60) return "#059669";
  if (score >= 30) return "#d97706";
  return "#dc2626";
}

function getScoreBg(score: number): string {
  if (score >= 60) return "#ecfdf5";
  if (score >= 30) return "#fffbeb";
  return "#fef2f2";
}

function getScoreBorder(score: number): string {
  if (score >= 60) return "#a7f3d0";
  if (score >= 30) return "#fde68a";
  return "#fecaca";
}

function getScoreLabel(score: number): string {
  if (score >= 60) return "Strong visibility";
  if (score >= 30) return "Moderate visibility";
  return "Low visibility";
}

function formatAveragePosition(
  position: "early" | "mid" | "late" | "none",
): string {
  if (position === "early") return "Mentioned early";
  if (position === "mid") return "Mentioned mid-response";
  if (position === "late") return "Mentioned late";
  return "-";
}

const PDFReport = forwardRef<HTMLDivElement, { report: GEOReport }>(
  function PDFReport({ report }, ref) {
    const date = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const totalQuestions = report.perQuestion.length;

    return (
      <div
        ref={ref}
        style={{
          position: "fixed",
          left: "-9999px",
          top: 0,
          width: "794px",
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
          fontSize: "12px",
          lineHeight: "1.5",
          color: "#1a1a1a",
          backgroundColor: "#ffffff",
        }}
      >
        {/* HEADER BAR */}
        <div
          data-pdf-section
          style={{
            padding: "32px 52px",
            backgroundColor: "#18181b",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "10px",
                backgroundColor: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "16px",
                fontWeight: "800",
                color: "#18181b",
              }}
            >
              C
            </div>
            <div>
              <p style={{ fontSize: "15px", fontWeight: "700", color: "#ffffff", letterSpacing: "-0.3px" }}>
                codepup.ai
              </p>
              <p style={{ fontSize: "10px", color: "#a1a1aa", letterSpacing: "0.5px" }}>
                Generative Engine Optimization
              </p>
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <p style={{ fontSize: "10px", color: "#71717a", textTransform: "uppercase", letterSpacing: "1.5px" }}>
              Report Date
            </p>
            <p style={{ fontSize: "13px", color: "#e4e4e7", fontWeight: "500" }}>{date}</p>
          </div>
        </div>

        {/* TITLE SECTION */}
        <div data-pdf-section style={{ padding: "40px 52px 32px" }}>
          <p style={{ fontSize: "11px", color: "#a1a1aa", textTransform: "uppercase", letterSpacing: "2px", marginBottom: "8px" }}>
            GEO Visibility Report
          </p>
          <h1 style={{ fontSize: "36px", fontWeight: "800", color: "#18181b", letterSpacing: "-1.5px", lineHeight: "1.1", marginBottom: "6px" }}>
            {report.siteName}
          </h1>
          <p style={{ fontSize: "13px", fontFamily: "monospace", color: "#a1a1aa" }}>
            {report.url}
          </p>
        </div>

        {/* DIVIDER + SCORE + METRICS */}
        <div data-pdf-section style={{ padding: "0 52px 0" }}>
          <div style={{ height: "1px", backgroundColor: "#e4e4e7", marginBottom: "32px" }} />
          <SectionLabel>Executive Summary</SectionLabel>

          <div style={{ display: "flex", gap: "20px", marginBottom: "0" }}>
            {/* Big score card */}
            <div
              style={{
                flex: "0 0 220px",
                padding: "32px 28px",
                borderRadius: "20px",
                backgroundColor: getScoreBg(report.overallScore),
                border: `2px solid ${getScoreBorder(report.overallScore)}`,
                textAlign: "center",
              }}
            >
              <p style={{ fontSize: "10px", textTransform: "uppercase", letterSpacing: "2px", color: "#71717a", marginBottom: "12px" }}>
                GEO Score
              </p>
              <p
                style={{
                  fontSize: "64px",
                  fontWeight: "900",
                  fontFamily: "monospace",
                  letterSpacing: "-4px",
                  lineHeight: "1",
                  color: getScoreColor(report.overallScore),
                }}
              >
                {report.overallScore}
                <span style={{ fontSize: "28px", letterSpacing: "-1px" }}>%</span>
              </p>
              <p style={{ fontSize: "11px", fontWeight: "600", color: getScoreColor(report.overallScore), marginTop: "10px" }}>
                {getScoreLabel(report.overallScore)}
              </p>
            </div>

            {/* Metrics 2x2 */}
            <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <MetricBox
                label="Mention Rate"
                value={`${report.mentionRate}%`}
                sub="of prompts returned a mention"
                color="#0284c7"
                bg="#f0f9ff"
                border="#bae6fd"
              />
              <MetricBox
                label="Citation Rate"
                value={`${report.citationRate}%`}
                sub="of mentions include a link"
                color="#7c3aed"
                bg="#f5f3ff"
                border="#c4b5fd"
              />
              <MetricBox
                label="Avg Position"
                value={formatAveragePosition(report.avgMentionPosition)}
                sub="where you appear in responses"
                color="#18181b"
                bg="#f4f4f5"
                border="#d4d4d8"
              />
              <div
                style={{
                  padding: "18px 20px",
                  borderRadius: "14px",
                  backgroundColor: "#f4f4f5",
                  border: "1px solid #d4d4d8",
                }}
              >
                <p style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "1.5px", color: "#71717a", marginBottom: "8px" }}>
                  Sentiment
                </p>
                <div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}>
                  <span style={{ fontSize: "28px", fontWeight: "800", fontFamily: "monospace", color: "#059669", letterSpacing: "-1px" }}>
                    {report.sentimentBreakdown.positive}
                  </span>
                  <span style={{ fontSize: "16px", color: "#d4d4d8" }}>/</span>
                  <span style={{ fontSize: "20px", fontWeight: "700", fontFamily: "monospace", color: "#71717a" }}>
                    {report.sentimentBreakdown.neutral}
                  </span>
                  <span style={{ fontSize: "16px", color: "#d4d4d8" }}>/</span>
                  <span style={{ fontSize: "20px", fontWeight: "700", fontFamily: "monospace", color: "#dc2626" }}>
                    {report.sentimentBreakdown.negative}
                  </span>
                </div>
                <p style={{ fontSize: "9px", color: "#a1a1aa", marginTop: "4px" }}>positive / neutral / negative</p>
              </div>
            </div>
          </div>
        </div>

        {/* PROVIDER BREAKDOWN */}
        <div data-pdf-section style={{ padding: "0 52px 32px" }}>
          <SectionLabel>Visibility by Provider</SectionLabel>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "14px" }}>
            {report.perLLM.map((llm) => (
              <div
                key={llm.provider}
                style={{
                  padding: "22px 24px",
                  borderRadius: "16px",
                  backgroundColor: getScoreBg(llm.score),
                  border: `1.5px solid ${getScoreBorder(llm.score)}`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
                  <p style={{ fontSize: "14px", fontWeight: "700", color: "#27272a" }}>
                    {PROVIDER_LABELS[llm.provider] || llm.provider}
                  </p>
                  <p
                    style={{
                      fontSize: "28px",
                      fontWeight: "900",
                      fontFamily: "monospace",
                      letterSpacing: "-2px",
                      lineHeight: "1",
                      color: getScoreColor(llm.score),
                    }}
                  >
                    {llm.score}%
                  </p>
                </div>
                <div style={{ borderTop: `1px solid ${getScoreBorder(llm.score)}`, paddingTop: "12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                    <span style={{ fontSize: "11px", color: "#71717a" }}>Mentions</span>
                    <span style={{ fontSize: "12px", fontWeight: "700", fontFamily: "monospace", color: "#27272a" }}>
                      {llm.mentionCount}<span style={{ color: "#a1a1aa", fontWeight: "400" }}>/{totalQuestions}</span>
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "11px", color: "#71717a" }}>Citations</span>
                    <span style={{ fontSize: "12px", fontWeight: "700", fontFamily: "monospace", color: "#27272a" }}>
                      {llm.citationCount}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* QUESTION TABLE */}
        {/* Prompt header */}
        <div data-pdf-section style={{ padding: "0 52px 0" }}>
          <SectionLabel>Prompt-by-Prompt Analysis</SectionLabel>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ backgroundColor: "#f9fafb" }}>
                <th style={{ ...thStyle, width: "44%", textAlign: "left" }}>Prompt</th>
                <th style={{ ...thStyle, textAlign: "center" }}>ChatGPT</th>
                <th style={{ ...thStyle, textAlign: "center" }}>Gemini</th>
                <th style={{ ...thStyle, textAlign: "center" }}>Perplexity</th>
              </tr>
            </thead>
          </table>
        </div>

        {/* Each prompt row is its own section - page breaks land between rows */}
        {report.perQuestion.map((q, i) => (
          <div key={i} data-pdf-section style={{ padding: "0 52px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                <tr style={{ backgroundColor: i % 2 === 0 ? "#ffffff" : "#fafafa" }}>
                  <td style={{ ...tdStyle, width: "44%", verticalAlign: "top" }}>
                    <span style={{ fontSize: "11px", color: "#27272a", lineHeight: "1.4" }}>
                      {q.question}
                    </span>
                    <span
                      style={{
                        display: "inline-block",
                        marginLeft: "6px",
                        padding: "1px 6px",
                        borderRadius: "4px",
                        backgroundColor: "#f4f4f5",
                        fontSize: "8px",
                        fontFamily: "monospace",
                        textTransform: "uppercase",
                        letterSpacing: "0.5px",
                        color: "#a1a1aa",
                        verticalAlign: "middle",
                      }}
                    >
                      {q.category}
                    </span>
                  </td>
                  {["chatgpt", "gemini", "perplexity"].map((provider) => {
                    const result = q.results.find((r) => r.provider === provider);
                    if (!result || result.mentionType === "none") {
                      return (
                        <td key={provider} style={{ ...tdStyle, textAlign: "center", verticalAlign: "middle" }}>
                          <span
                            style={{
                              display: "inline-block",
                              width: "8px",
                              height: "8px",
                              borderRadius: "50%",
                              backgroundColor: "#e4e4e7",
                            }}
                          />
                        </td>
                      );
                    }
                    return (
                      <td key={provider} style={{ ...tdStyle, textAlign: "center", verticalAlign: "middle" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "3px 10px",
                            borderRadius: "99px",
                            fontSize: "10px",
                            fontWeight: "600",
                            color: result.mentionType === "direct" ? "#059669" : "#d97706",
                            backgroundColor: result.mentionType === "direct" ? "#ecfdf5" : "#fffbeb",
                            border: `1px solid ${result.mentionType === "direct" ? "#a7f3d0" : "#fde68a"}`,
                          }}
                        >
                          {result.mentionType === "direct" ? "Direct" : "Contextual"}
                        </span>
                        {result.citations.some((c) => c.isTarget) && (
                          <span
                            style={{
                              display: "block",
                              marginTop: "4px",
                              fontSize: "9px",
                              fontWeight: "600",
                              color: "#7c3aed",
                            }}
                          >
                            + cited
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        ))}

        {/* spacing after questions */}
        <div data-pdf-section style={{ height: "16px" }} />

        {/* COMPETITORS */}
        {report.competitors.length > 0 && (
          <div data-pdf-section style={{ padding: "0 52px 32px" }}>
            <SectionLabel>Competitor Visibility</SectionLabel>

            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ backgroundColor: "#f9fafb" }}>
                  <th style={{ ...thStyle, textAlign: "left" }}>Brand</th>
                  <th style={{ ...thStyle, textAlign: "center", width: "120px" }}>Mentions</th>
                  <th style={{ ...thStyle, textAlign: "center", width: "120px" }}>Citations</th>
                </tr>
              </thead>
              <tbody>
                {report.competitors.slice(0, 10).map((c, i) => (
                  <tr key={c.name} style={{ backgroundColor: i % 2 === 0 ? "#ffffff" : "#fafafa" }}>
                    <td style={tdStyle}>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "22px",
                            height: "22px",
                            borderRadius: "6px",
                            backgroundColor: "#f4f4f5",
                            fontFamily: "monospace",
                            fontSize: "10px",
                            fontWeight: "700",
                            color: "#a1a1aa",
                          }}
                        >
                          {i + 1}
                        </span>
                        <span style={{ fontSize: "12px", fontWeight: "600", color: "#27272a" }}>{c.name}</span>
                      </div>
                    </td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>
                      <span style={{ fontFamily: "monospace", fontWeight: "700", fontSize: "13px", color: "#27272a" }}>
                        {c.mentionCount}
                      </span>
                    </td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>
                      <span style={{ fontFamily: "monospace", fontSize: "12px", color: "#71717a" }}>
                        {c.citationCount}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TECHNICAL SIGNALS */}
        {report.technicalAudit && (
          <div data-pdf-section style={{ padding: "0 52px 32px" }}>
            <SectionLabel>Technical AI-SEO Signals</SectionLabel>
            {(() => {
              const a = report.technicalAudit!;
              const botsBlocked = a.robots.access.filter((b) => !b.allowed);
              const homepageSchema = a.schema[0];
              const productSchema = a.schema.find((s) =>
                /\/products?\//.test(s.url),
              );
              const hasOrg =
                homepageSchema?.types.includes("Organization") ?? false;
              const hasProduct =
                productSchema?.types.some(
                  (t) => t === "Product" || t === "ProductGroup",
                ) ?? false;
              const stale =
                a.freshnessDays !== null && a.freshnessDays > 120;

              const rows: {
                label: string;
                ok: boolean;
                detail: string;
              }[] = [
                {
                  label: "AI crawler access (robots.txt)",
                  ok: botsBlocked.length === 0,
                  detail:
                    botsBlocked.length === 0
                      ? "All AI bots allowed"
                      : `Blocked: ${botsBlocked.map((b) => b.bot).join(", ")}`,
                },
                {
                  label: "llms.txt",
                  ok: a.llmsTxt.present,
                  detail: a.llmsTxt.present
                    ? `${a.llmsTxt.bytes} bytes`
                    : "Missing - add one with your top pages",
                },
                {
                  label: "Organization schema (homepage)",
                  ok: hasOrg,
                  detail: homepageSchema
                    ? homepageSchema.types.join(", ") || "none"
                    : "not sampled",
                },
                {
                  label: "Product schema (sample product page)",
                  ok: hasProduct,
                  detail: productSchema
                    ? productSchema.types.join(", ") || "none"
                    : "no product page sampled",
                },
                {
                  label: "Content freshness",
                  ok: !stale && a.freshnessDays !== null,
                  detail:
                    a.freshnessDays === null
                      ? "no lastmod in sitemap"
                      : `${a.freshnessDays}d since last update${stale ? " - stale" : ""}`,
                },
              ];

              return (
                <div>
                  {rows.map((r) => (
                    <div
                      key={r.label}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "12px",
                        padding: "10px 0",
                        borderBottom: "1px solid #f4f4f5",
                      }}
                    >
                      <span
                        style={{
                          flexShrink: 0,
                          width: "8px",
                          height: "8px",
                          marginTop: "6px",
                          borderRadius: "50%",
                          backgroundColor: r.ok ? "#10b981" : "#ef4444",
                        }}
                      />
                      <div style={{ flex: 1 }}>
                        <p
                          style={{
                            fontSize: "12px",
                            fontWeight: "600",
                            color: "#18181b",
                          }}
                        >
                          {r.label}
                        </p>
                        <p
                          style={{
                            fontSize: "11px",
                            color: "#71717a",
                            marginTop: "2px",
                          }}
                        >
                          {r.detail}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        {/* RECOMMENDATIONS (technical, executable) */}
        {(() => {
          const structuredRecs = report.recommendations.filter(
            (r): r is Exclude<typeof r, string> => typeof r === "object",
          );
          const legacyStrings = report.recommendations.filter(
            (r): r is string => typeof r === "string",
          );
          const executable = structuredRecs.filter(
            (r) =>
              (r as { remediation?: { kind?: string } }).remediation?.kind !==
                "strategy-only" &&
              (r as { remediation?: { kind?: string } }).remediation?.kind !==
                undefined,
          );
          const strategyOnly = structuredRecs.filter(
            (r) =>
              (r as { remediation?: { kind?: string } }).remediation?.kind ===
              "strategy-only",
          );

          return (
            <>
              {executable.length > 0 && (
                <div data-pdf-section style={{ padding: "0 52px 32px" }}>
                  <SectionLabel>Recommendations (executable)</SectionLabel>
                  {executable.map((rec) => (
                    <PdfRecommendation key={rec.id} rec={rec} />
                  ))}
                </div>
              )}

              {strategyOnly.length > 0 && (
                <div data-pdf-section style={{ padding: "0 52px 32px" }}>
                  <SectionLabel>Strategic guidance</SectionLabel>
                  <p
                    style={{
                      fontSize: "11px",
                      color: "#71717a",
                      marginBottom: "12px",
                    }}
                  >
                    These require human judgment - not auto-fixable.
                  </p>
                  {strategyOnly.map((rec) => (
                    <PdfRecommendation key={rec.id} rec={rec} compact />
                  ))}
                </div>
              )}

              {legacyStrings.length > 0 && (
                <div data-pdf-section style={{ padding: "0 52px 32px" }}>
                  <SectionLabel>Recommendations</SectionLabel>
                  {legacyStrings.map((s, i) => (
                    <p
                      key={i}
                      data-pdf-section
                      style={{
                        fontSize: "12px",
                        color: "#3f3f46",
                        lineHeight: "1.65",
                        padding: "10px 0",
                        borderBottom:
                          i < legacyStrings.length - 1
                            ? "1px solid #f4f4f5"
                            : "none",
                      }}
                    >
                      {s}
                    </p>
                  ))}
                </div>
              )}
            </>
          );
        })()}

        {/* FOOTER */}
        <div
          data-pdf-section
          style={{
            padding: "8px 52px 32px",
          }}
        >
          <div
            style={{
              padding: "24px 0 0",
              borderTop: "2px solid #18181b",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
            }}
          >
          <div>
            <p style={{ fontSize: "12px", color: "#3f3f46" }}>
              Prepared by the{" "}
              <span style={{ fontWeight: "700", color: "#18181b" }}>codepup.ai</span>{" "}
              team
            </p>
            <p style={{ fontSize: "10px", color: "#a1a1aa", marginTop: "4px", maxWidth: "400px", lineHeight: "1.5" }}>
              This report reflects AI chatbot responses at the time of
              generation. Visibility scores may vary as LLMs update their
              training data and search capabilities.
            </p>
          </div>
          <p style={{ fontFamily: "monospace", fontSize: "11px", color: "#a1a1aa" }}>
            codepup.ai/geo
          </p>
          </div>
        </div>
      </div>
    );
  }
);

export default PDFReport;

// Helpers

type StructuredRec = Exclude<GEOReport["recommendations"][number], string>;

function PdfRecommendation({
  rec,
  compact = false,
}: {
  rec: StructuredRec;
  compact?: boolean;
}) {
  const sev = (rec as { severity: string }).severity;
  const bg =
    sev === "P0"
      ? "#dc2626"
      : sev === "P1"
        ? "#d97706"
        : sev === "P2"
          ? "#71717a"
          : "#18181b";
  const steps =
    (rec as { remediation?: { steps?: unknown[] } }).remediation?.steps ?? [];
  const verify = (rec as { remediation?: { verify?: { signal: string } } })
    .remediation?.verify;
  const effort = (rec as { remediation?: { effort: string } }).remediation?.effort;
  const impact = (rec as { remediation?: { impact: string } }).remediation?.impact;

  return (
    <div
      data-pdf-section
      style={{
        padding: "14px 0",
        borderBottom: "1px solid #f4f4f5",
      }}
    >
      <div style={{ display: "flex", gap: "12px" }}>
        <span
          style={{
            flexShrink: 0,
            minWidth: "30px",
            height: "20px",
            borderRadius: "4px",
            backgroundColor: bg,
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "9px",
            fontWeight: "800",
            fontFamily: "monospace",
          }}
        >
          {sev}
        </span>
        <div style={{ flex: 1 }}>
          <p
            style={{ fontSize: "12px", fontWeight: "700", color: "#18181b" }}
          >
            {(rec as { title: string }).title}
            {effort && (
              <span
                style={{
                  marginLeft: "8px",
                  fontSize: "9px",
                  color: "#71717a",
                  fontWeight: "500",
                }}
              >
                - Effort {effort} - Impact {impact}
              </span>
            )}
          </p>
          <p
            style={{
              fontSize: "11px",
              color: "#3f3f46",
              lineHeight: "1.6",
              marginTop: "4px",
            }}
          >
            {(rec as { action: string }).action}
          </p>
          {(rec as { evidence?: string }).evidence && (
            <p style={{ fontSize: "10px", color: "#a1a1aa", marginTop: "4px" }}>
              Evidence: {(rec as { evidence: string }).evidence}
            </p>
          )}
          {!compact && steps.length > 0 && (
            <div style={{ marginTop: "10px" }}>
              {(steps as RemediationStepShape[]).map((step, i) => (
                <PdfStep key={i} step={step} index={i} />
              ))}
              {verify && (
                <p
                  style={{
                    fontSize: "10px",
                    color: "#1e40af",
                    marginTop: "6px",
                    fontStyle: "italic",
                  }}
                >
                  Verify: {verify.signal}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Narrow typing - the PDF only inspects the fields it renders.
type RemediationStepShape = {
  kind: string;
  path?: string;
  setting?: string;
  instructions?: string;
  file?: string;
  content?: string;
  snippet?: string;
  location?: string;
  find?: string;
  replace?: string;
  reason?: string;
  appName?: string;
  appStoreUrl?: string;
  configSteps?: string[];
  strategy?: string;
  count?: number;
  refreshFields?: string[];
  brief?: string;
  targetUrls?: string[];
  pluginName?: string;
  pluginSlug?: string;
};

function PdfStep({ step, index }: { step: RemediationStepShape; index: number }) {
  const stepHeader = (
    <p
      style={{
        fontSize: "9px",
        color: "#71717a",
        textTransform: "uppercase",
        letterSpacing: "0.05em",
        fontWeight: "600",
        marginBottom: "4px",
      }}
    >
      Step {index + 1}
    </p>
  );
  const codeStyle: React.CSSProperties = {
    backgroundColor: "#18181b",
    color: "#e4e4e7",
    fontFamily: "monospace",
    fontSize: "9px",
    padding: "8px",
    borderRadius: "4px",
    whiteSpace: "pre-wrap",
    wordBreak: "break-all",
    maxHeight: "200px",
    overflow: "hidden",
  };

  switch (step.kind) {
    case "admin-path":
      return (
        <div style={{ marginTop: "8px" }}>
          {stepHeader}
          <p style={{ fontSize: "10px", fontFamily: "monospace", color: "#18181b" }}>
            {step.path}
          </p>
          <p style={{ fontSize: "10px", color: "#18181b", fontWeight: "600", marginTop: "2px" }}>
            Setting: {step.setting}
          </p>
          <p style={{ fontSize: "10px", color: "#52525b", marginTop: "2px" }}>
            {step.instructions}
          </p>
        </div>
      );
    case "theme-file-create":
      return (
        <div style={{ marginTop: "8px" }}>
          {stepHeader}
          <p style={{ fontSize: "10px", color: "#18181b", fontWeight: "600" }}>
            Create <code>{step.file}</code>
          </p>
          <pre style={codeStyle}>{step.content}</pre>
        </div>
      );
    case "theme-file-append":
      return (
        <div style={{ marginTop: "8px" }}>
          {stepHeader}
          <p style={{ fontSize: "10px", color: "#18181b", fontWeight: "600" }}>
            Append to <code>{step.file}</code> ({step.location})
          </p>
          <pre style={codeStyle}>{step.snippet}</pre>
        </div>
      );
    case "app-install":
      return (
        <div style={{ marginTop: "8px" }}>
          {stepHeader}
          <p style={{ fontSize: "10px", color: "#18181b", fontWeight: "600" }}>
            Install app: {step.appName}
          </p>
          <p style={{ fontSize: "10px", color: "#2563eb" }}>{step.appStoreUrl}</p>
          <ol style={{ paddingLeft: "16px", margin: "4px 0 0", fontSize: "10px", color: "#52525b" }}>
            {(step.configSteps ?? []).map((s, i) => (
              <li key={i} style={{ marginTop: "2px" }}>
                {s}
              </li>
            ))}
          </ol>
        </div>
      );
    case "product-bulk-refresh":
      return (
        <div style={{ marginTop: "8px" }}>
          {stepHeader}
          <p style={{ fontSize: "10px", color: "#18181b", fontWeight: "600" }}>
            Bulk refresh: top {step.count} products by {step.strategy}
          </p>
          <p style={{ fontSize: "10px", color: "#52525b", marginTop: "4px", fontStyle: "italic" }}>
            {step.brief}
          </p>
        </div>
      );
    case "content-edit":
      return (
        <div style={{ marginTop: "8px" }}>
          {stepHeader}
          <p style={{ fontSize: "10px", color: "#52525b", fontStyle: "italic" }}>
            {step.brief}
          </p>
        </div>
      );
    default:
      return null;
  }
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        fontSize: "9px",
        fontWeight: "700",
        textTransform: "uppercase",
        letterSpacing: "2.5px",
        color: "#a1a1aa",
        marginBottom: "16px",
        paddingBottom: "8px",
        borderBottom: "1px solid #f4f4f5",
      }}
    >
      {children}
    </p>
  );
}

function MetricBox({
  label,
  value,
  sub,
  color,
  bg,
  border,
}: {
  label: string;
  value: string;
  sub: string;
  color: string;
  bg: string;
  border: string;
}) {
  return (
    <div
      style={{
        padding: "18px 20px",
        borderRadius: "14px",
        backgroundColor: bg,
        border: `1px solid ${border}`,
      }}
    >
      <p style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "1.5px", color: "#71717a", marginBottom: "8px" }}>
        {label}
      </p>
      <p
        style={{
          fontSize: "28px",
          fontWeight: "800",
          fontFamily: "monospace",
          letterSpacing: "-1.5px",
          color,
          lineHeight: "1",
        }}
      >
        {value}
      </p>
      <p style={{ fontSize: "9px", color: "#a1a1aa", marginTop: "6px" }}>{sub}</p>
    </div>
  );
}

const thStyle: React.CSSProperties = {
  padding: "10px 14px",
  fontSize: "9px",
  fontWeight: "700",
  textTransform: "uppercase",
  letterSpacing: "2px",
  color: "#a1a1aa",
  borderBottom: "2px solid #e4e4e7",
};

const tdStyle: React.CSSProperties = {
  padding: "12px 14px",
  borderBottom: "1px solid #f4f4f5",
};




