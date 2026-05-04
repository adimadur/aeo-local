"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface ScoreChartProps {
  data: { date: string; score: number }[];
  currentScore?: number | null;
  scoreDelta?: number | null;
}

interface TooltipPayload {
  value: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2 shadow-lg">
      <p className="text-xs text-zinc-400">{label}</p>
      <p className="font-mono text-sm font-semibold text-zinc-900">
        {payload[0].value.toFixed(1)}%
      </p>
    </div>
  );
}

export function ScoreChart({
  data,
  currentScore,
  scoreDelta,
}: ScoreChartProps) {
  const showDelta = scoreDelta !== null && scoreDelta !== undefined && scoreDelta !== 0;
  const isPositive = (scoreDelta ?? 0) > 0;

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm transition-shadow duration-200 hover:shadow-md h-full">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400 mb-3">
        Visibility Score
      </p>

      {/* Big score number + delta */}
      <div className="flex items-end gap-3 mb-6">
        <span className="font-mono text-4xl font-bold tabular-nums text-zinc-900 leading-none">
          {currentScore !== null && currentScore !== undefined
            ? `${currentScore}%`
            : "—"}
        </span>
        {showDelta && (
          <span
            className={`mb-1 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium ${
              isPositive
                ? "bg-emerald-50 text-emerald-600"
                : "bg-rose-50 text-rose-500"
            }`}
          >
            {isPositive ? "+" : ""}
            {scoreDelta!.toFixed(1)}%
          </span>
        )}
      </div>

      {/* Chart — or centered single-point display */}
      {data.length <= 1 ? (
        <div className="flex flex-col items-center justify-center h-[200px] text-center">
          <div className="relative flex items-center justify-center">
            <svg width="120" height="120" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="52" fill="none" stroke="#e4e4e7" strokeWidth="8" />
              <circle
                cx="60" cy="60" r="52"
                fill="none" stroke="#18181b" strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${(currentScore ?? 0) * 3.27} 327`}
                transform="rotate(-90 60 60)"
              />
            </svg>
            <span className="absolute font-mono text-2xl font-bold text-zinc-900">
              {currentScore ?? 0}%
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-3">
            Run more reports to see trends over time
          </p>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart
            data={data}
            margin={{ top: 4, right: 4, left: -24, bottom: 0 }}
          >
            <defs>
              <linearGradient id="scoreGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#18181b" stopOpacity={0.08} />
                <stop offset="95%" stopColor="#18181b" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#e4e4e7"
              vertical={false}
            />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "#a1a1aa" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              domain={[0, 100]}
              tickFormatter={(v: number) => `${v}%`}
              tick={{ fontSize: 11, fill: "#a1a1aa" }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="score"
              stroke="#18181b"
              strokeWidth={2}
              fill="url(#scoreGradient)"
              dot={false}
              activeDot={{ r: 4, fill: "#18181b", strokeWidth: 0 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
