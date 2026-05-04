"use client";

import { useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend,
} from "recharts";
import {
  PromptSentimentList,
  SENTIMENT_COLORS,
  type PromptSentiment,
} from "./prompt-sentiment-list";
import { ProviderDrilldown } from "./provider-drilldown";

interface TimeSeriesPoint {
  date: string;
  index: number;
  positive: number;
  neutral: number;
  negative: number;
}

interface LLMSentimentItem {
  provider: string;
  positive: number;
  neutral: number;
  negative: number;
}

interface SentimentChartsProps {
  timeSeriesData: TimeSeriesPoint[];
  llmSentiment: LLMSentimentItem[];
  latestReportPrompts: PromptSentiment[];
  latestReportDateLabel: string;
}

const POSITIVE = SENTIMENT_COLORS.positive;
const NEUTRAL = SENTIMENT_COLORS.neutral;
const NEGATIVE = SENTIMENT_COLORS.negative;

const customTooltipStyle = {
  borderRadius: "10px",
  border: "none",
  boxShadow: "0 4px 24px rgba(0,0,0,0.08)",
  fontSize: 12,
  fontFamily: "inherit",
  padding: "10px 14px",
};

// Map the chart's display label back to the canonical provider key used in
// perQuestion[].results[].provider (lowercase identifiers).
const LABEL_TO_PROVIDER: Record<string, string> = {
  ChatGPT: "chatgpt",
  Gemini: "gemini",
  Perplexity: "perplexity",
};

export function SentimentCharts({
  timeSeriesData,
  llmSentiment,
  latestReportPrompts,
  latestReportDateLabel,
}: SentimentChartsProps) {
  const showTimeSeries = timeSeriesData.length > 1;
  const [selectedProvider, setSelectedProvider] = useState<{
    key: string;
    label: string;
  } | null>(null);

  const handleBarClick = (data: { activeLabel?: string | number } | null) => {
    const label = data?.activeLabel;
    if (typeof label !== "string") return;
    const key = LABEL_TO_PROVIDER[label];
    if (!key) return;
    setSelectedProvider({ key, label });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Stacked area chart */}
      <div className="rounded-2xl border border-zinc-100 bg-white p-6 shadow-sm">
        <h2 className="mb-6 text-sm font-bold tracking-tight text-zinc-900">
          Sentiment Over Time
        </h2>
        {showTimeSeries ? (
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={timeSeriesData}>
              <defs>
                <linearGradient id="posGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={POSITIVE} stopOpacity={0.15} />
                  <stop offset="100%" stopColor={POSITIVE} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="neutGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={NEUTRAL} stopOpacity={0.12} />
                  <stop offset="100%" stopColor={NEUTRAL} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="negGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={NEGATIVE} stopOpacity={0.12} />
                  <stop offset="100%" stopColor={NEGATIVE} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#f4f4f5" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: "#a1a1aa", fontFamily: "inherit" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#a1a1aa", fontFamily: "var(--font-mono, monospace)" }}
                axisLine={false}
                tickLine={false}
                width={32}
              />
              <Tooltip contentStyle={customTooltipStyle} />
              <Legend
                wrapperStyle={{ fontSize: 12, fontFamily: "inherit", paddingTop: 12 }}
                iconType="circle"
                iconSize={8}
              />
              <Area
                type="monotone"
                dataKey="positive"
                name="Positive"
                stackId="1"
                stroke={POSITIVE}
                fill="url(#posGrad)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="neutral"
                name="Neutral"
                stackId="1"
                stroke={NEUTRAL}
                fill="url(#neutGrad)"
                strokeWidth={1.5}
              />
              <Area
                type="monotone"
                dataKey="negative"
                name="Negative"
                stackId="1"
                stroke={NEGATIVE}
                fill="url(#negGrad)"
                strokeWidth={1.5}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-24 items-center justify-center">
            <p className="text-sm text-zinc-400">
              Run more reports to see sentiment trends over time.
            </p>
          </div>
        )}
      </div>

      {/* Per-LLM sentiment breakdown — refined horizontal bars */}
      <div className="rounded-2xl border border-zinc-100 bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-baseline justify-between">
          <h2 className="text-sm font-bold tracking-tight text-zinc-900">
            Sentiment by Provider
          </h2>
          <p className="text-[11px] text-zinc-400">
            Click a provider to see its answers
          </p>
        </div>
        <div className="[&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_svg]:outline-none">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart
            data={llmSentiment}
            layout="vertical"
            barCategoryGap="25%"
            barSize={20}
            onClick={handleBarClick}
            accessibilityLayer={false}
            style={{ cursor: "pointer", outline: "none" }}
          >
            <CartesianGrid horizontal={false} stroke="#fafafa" />
            <XAxis
              type="number"
              tick={{ fontSize: 11, fill: "#a1a1aa", fontFamily: "var(--font-mono, monospace)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="provider"
              tick={{ fontSize: 12, fill: "#52525b", fontWeight: 600, fontFamily: "inherit" }}
              axisLine={false}
              tickLine={false}
              width={90}
            />
            <Tooltip contentStyle={customTooltipStyle} />
            <Legend
              wrapperStyle={{ fontSize: 12, fontFamily: "inherit", paddingTop: 12 }}
              iconType="circle"
              iconSize={8}
            />
            <Bar dataKey="positive" name="Positive" fill={POSITIVE} radius={[0, 6, 6, 0]} stackId="a" activeBar={false} />
            <Bar dataKey="neutral" name="Neutral" fill={NEUTRAL} radius={[0, 0, 0, 0]} stackId="a" activeBar={false} />
            <Bar dataKey="negative" name="Negative" fill={NEGATIVE} radius={[0, 6, 6, 0]} stackId="a" activeBar={false} />
          </BarChart>
        </ResponsiveContainer>
        </div>
      </div>

      {/* Provider drill-down — opens when a bar in "Sentiment by Provider" is clicked */}
      {selectedProvider && (
        <ProviderDrilldown
          provider={selectedProvider.key}
          providerLabel={selectedProvider.label}
          prompts={latestReportPrompts}
          onClose={() => setSelectedProvider(null)}
        />
      )}

      {/* Per-prompt drill-down */}
      <PromptSentimentList
        prompts={latestReportPrompts}
        dateLabel={latestReportDateLabel}
      />
    </div>
  );
}
