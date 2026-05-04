"use client";

import { useMemo, useState } from "react";

type LeaderboardEntry = {
  brandId: string;
  brand: string;
  country: string;
  industry: string;
  overallScore: number;
  citationRate: number;
  reportUpdatedAt: string;
};

const ink = "#0a0a0a";
const muted = "#737373";
const line = "#e7e5e4";
const paper = "#fafaf9";
const violet = "#d97757";
const violetSoft = "#fbeee5";
const serif = '"Instrument Serif", "Times New Roman", serif';

export function LeaderboardClient({ entries }: { entries: LeaderboardEntry[] }) {
  const pageSize = 10;
  const [country, setCountry] = useState("All countries");
  const [industry, setIndustry] = useState("All industries");
  const [page, setPage] = useState(1);

  const countries = useMemo(
    () => ["All countries", ...new Set(entries.map((entry) => entry.country))],
    [entries],
  );
  const industries = useMemo(
    () => ["All industries", ...new Set(entries.map((entry) => entry.industry))],
    [entries],
  );

  const filtered = useMemo(
    () =>
      entries.filter((entry) => {
        const countryMatch = country === "All countries" || entry.country === country;
        const industryMatch = industry === "All industries" || entry.industry === industry;
        return countryMatch && industryMatch;
      }),
    [country, industry, entries],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const paginatedEntries = filtered.slice(pageStart, pageStart + pageSize);

  const onCountryChange = (value: string) => {
    setCountry(value);
    setPage(1);
  };

  const onIndustryChange = (value: string) => {
    setIndustry(value);
    setPage(1);
  };

  return (
    <section className="py-16 md:py-24 border-y" style={{ borderColor: line, backgroundColor: paper }}>
      <div className="mx-auto w-full max-w-[1180px] px-6">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
          <div className="max-w-[760px]">
            <p className="text-[11px] uppercase tracking-[0.22em] font-semibold" style={{ color: violet }}>
              Leaderboard
            </p>
            <h1
              className="mt-3 leading-[1.02]"
              style={{
                fontSize: "clamp(2rem, 4.6vw, 4rem)",
                letterSpacing: "-0.04em",
                color: ink,
                fontWeight: 600,
              }}
            >
              Top AI visibility
              <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400, color: violet }}> by market</span>
            </h1>
            <p className="mt-4 text-[15px] md:text-[16px] leading-[1.6]" style={{ color: muted }}>
              Ranked using each company&apos;s latest generated report. Filter by country and industry.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full md:w-auto">
            <select
              value={country}
              onChange={(event) => onCountryChange(event.target.value)}
              className="h-10 rounded-[10px] px-3 text-[13px] bg-white border outline-none focus:ring-2"
              style={{ borderColor: line, color: ink, boxShadow: "0 1px 0 rgba(255,255,255,0.7) inset" }}
              aria-label="Filter by country"
            >
              {countries.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>

            <select
              value={industry}
              onChange={(event) => onIndustryChange(event.target.value)}
              className="h-10 rounded-[10px] px-3 text-[13px] bg-white border outline-none focus:ring-2"
              style={{ borderColor: line, color: ink, boxShadow: "0 1px 0 rgba(255,255,255,0.7) inset" }}
              aria-label="Filter by industry"
            >
              {industries.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-10 hidden md:block overflow-hidden rounded-[16px] border bg-white" style={{ borderColor: line }}>
          <table className="w-full">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-[0.18em]" style={{ color: muted, backgroundColor: "#fcfcfb" }}>
                <th className="py-3 px-4 font-semibold">Rank</th>
                <th className="py-3 px-4 font-semibold">Brand</th>
                <th className="py-3 px-4 font-semibold">Country</th>
                <th className="py-3 px-4 font-semibold">Industry</th>
                <th className="py-3 px-4 font-semibold text-right">AI score</th>
                <th className="py-3 px-4 font-semibold text-right">Citation rate</th>
              </tr>
            </thead>
            <tbody>
              {paginatedEntries.map((entry, index) => (
                <tr key={entry.brandId} className="border-t" style={{ borderColor: line }}>
                  <td className="py-4 px-4 text-[13px]" style={{ color: muted }}>
                    #{pageStart + index + 1}
                  </td>
                  <td className="py-4 px-4 text-[14px] font-medium" style={{ color: ink }}>
                    {entry.brand}
                  </td>
                  <td className="py-4 px-4 text-[13px]" style={{ color: muted }}>
                    {entry.country}
                  </td>
                  <td className="py-4 px-4 text-[13px]" style={{ color: muted }}>
                    {entry.industry}
                  </td>
                  <td className="py-4 px-4 text-right">
                    <span className="inline-flex items-center h-7 px-2 rounded-[8px] text-[12px] font-semibold" style={{ color: violet, backgroundColor: violetSoft }}>
                      {entry.overallScore.toFixed(1)}
                    </span>
                  </td>
                  <td className="py-4 px-4 text-[13px] text-right" style={{ color: ink }}>
                    {entry.citationRate.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 grid md:hidden gap-3">
          {paginatedEntries.map((entry, index) => (
            <div key={entry.brandId} className="rounded-[14px] border bg-white p-4" style={{ borderColor: line }}>
              <div className="flex items-center justify-between">
                <p className="text-[12px]" style={{ color: muted }}>
                  #{pageStart + index + 1}
                </p>
                <span className="inline-flex items-center h-7 px-2 rounded-[8px] text-[12px] font-semibold" style={{ color: violet, backgroundColor: violetSoft }}>
                  Score {entry.overallScore.toFixed(1)}
                </span>
              </div>
              <p className="mt-2 text-[16px] font-medium" style={{ color: ink }}>
                {entry.brand}
              </p>
              <p className="mt-1 text-[13px]" style={{ color: muted }}>
                {entry.country} · {entry.industry}
              </p>
              <p className="mt-2 text-[13px]" style={{ color: ink }}>
                Citation rate {entry.citationRate.toFixed(1)}%
              </p>
            </div>
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="mt-6 rounded-[14px] border bg-white p-6 text-[14px]" style={{ borderColor: line, color: muted }}>
            No companies found for this filter.
          </div>
        )}

        {filtered.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px]" style={{ color: muted }}>
              Showing {pageStart + 1}-{Math.min(pageStart + pageSize, filtered.length)} of {filtered.length}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="h-9 px-3 rounded-[10px] border text-[13px] disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ borderColor: line, color: ink, backgroundColor: "#fff" }}
              >
                Previous
              </button>
              <span className="text-[13px]" style={{ color: muted }}>
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="h-9 px-3 rounded-[10px] border text-[13px] disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ borderColor: line, color: ink, backgroundColor: "#fff" }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
