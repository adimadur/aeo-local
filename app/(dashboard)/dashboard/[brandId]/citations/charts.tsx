"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from "recharts";

interface CitationTimePoint {
  date: string;
  index: number;
  citationRate: number;
}

interface LLMCitationItem {
  provider: string;
  citations: number;
}

interface TopDomain {
  domain: string;
  count: number;
}

interface CitationsChartsProps {
  citationTimeSeries: CitationTimePoint[];
  llmCitations: LLMCitationItem[];
  topDomains: TopDomain[];
}

export function CitationsCharts({
  citationTimeSeries,
  llmCitations,
  topDomains,
}: CitationsChartsProps) {
  const showTimeSeries = citationTimeSeries.length > 1;

  return (
    <div className="flex flex-col gap-4">
      {/* Line chart — citation rate over time */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-semibold text-zinc-700">
          Citation Rate Over Time
        </h2>
        {showTimeSeries ? (
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={citationTimeSeries}>
              <CartesianGrid vertical={false} stroke="#f4f4f5" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: "#71717a", fontFamily: "inherit" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: "#71717a", fontFamily: "var(--font-mono, monospace)" }}
                axisLine={false}
                tickLine={false}
                width={36}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "12px",
                  border: "1px solid #e4e4e7",
                  fontSize: 12,
                  fontFamily: "inherit",
                }}
                formatter={(value: unknown) => [`${value}%`, "Citation Rate"]}
              />
              <Line
                type="monotone"
                dataKey="citationRate"
                name="Citation Rate"
                stroke="#18181b"
                strokeWidth={2}
                dot={{ r: 4, fill: "#18181b", strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex flex-col items-center gap-2 py-8">
            <p className="font-mono text-3xl font-bold tabular-nums text-zinc-900">
              {citationTimeSeries[0]?.citationRate ?? 0}%
            </p>
            <p className="text-xs text-zinc-400">Current citation rate</p>
            <p className="mt-2 text-xs text-zinc-400">
              Run more reports to see trends over time.
            </p>
          </div>
        )}
      </div>

      {/* Per-LLM citation bar chart */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-semibold text-zinc-700">
          Citations by Provider
        </h2>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={llmCitations} barCategoryGap="40%">
            <CartesianGrid vertical={false} stroke="#f4f4f5" />
            <XAxis
              dataKey="provider"
              tick={{ fontSize: 12, fill: "#71717a", fontFamily: "inherit" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#71717a", fontFamily: "var(--font-mono, monospace)" }}
              axisLine={false}
              tickLine={false}
              width={28}
            />
            <Tooltip
              contentStyle={{
                borderRadius: "12px",
                border: "1px solid #e4e4e7",
                fontSize: 12,
                fontFamily: "inherit",
              }}
              cursor={{ fill: "#f4f4f5" }}
              formatter={(value: unknown) => [value as number, "Citations"]}
            />
            <Bar dataKey="citations" fill="#18181b" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Competitor domains table */}
      {topDomains.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <div className="border-b border-zinc-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-zinc-700">
              Most Cited Competitor Domains
            </h2>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-100">
                <th className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Domain
                </th>
                <th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Citation Count
                </th>
              </tr>
            </thead>
            <tbody>
              {topDomains.map((item, i) => (
                <tr
                  key={i}
                  className="border-b border-zinc-50 last:border-b-0 hover:bg-zinc-50/60"
                >
                  <td className="px-5 py-3 font-mono text-xs text-zinc-700">
                    {item.domain}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums text-zinc-900">
                    {item.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
