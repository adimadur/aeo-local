"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface BarDataItem {
  provider: string;
  avgScore: number;
}

interface InsightsChartsProps {
  barData: BarDataItem[];
}

export function InsightsCharts({ barData }: InsightsChartsProps) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={barData} barCategoryGap="40%">
        <CartesianGrid vertical={false} stroke="#f4f4f5" />
        <XAxis
          dataKey="provider"
          tick={{ fontSize: 12, fill: "#71717a", fontFamily: "inherit" }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          domain={[0, 100]}
          tick={{ fontSize: 11, fill: "#71717a", fontFamily: "var(--font-mono, monospace)" }}
          axisLine={false}
          tickLine={false}
          width={32}
        />
        <Tooltip
          contentStyle={{
            borderRadius: "12px",
            border: "1px solid #e4e4e7",
            boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
            fontSize: 12,
            fontFamily: "inherit",
          }}
          cursor={{ fill: "#f4f4f5" }}
          formatter={(value: unknown) => [`${value}`, "Avg Score"]}
        />
        <Bar dataKey="avgScore" fill="#18181b" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
