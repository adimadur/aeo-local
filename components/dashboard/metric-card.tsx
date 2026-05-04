import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string;
  delta?: number;
  subText?: string;
  valueTooltip?: string;
  valueTooltipPositionClassName?: string;
  className?: string;
}

export function MetricCard({
  label,
  value,
  delta,
  subText,
  valueTooltip,
  valueTooltipPositionClassName,
  className,
}: MetricCardProps) {
  const showDelta = delta !== undefined && delta !== 0;
  const isPositive = (delta ?? 0) > 0;

  return (
    <div
      className={cn(
        "rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm transition-shadow duration-200 hover:shadow-md",
        className
      )}
    >
      <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span>{label}</span>
          {valueTooltip ? (
            <span className="group relative inline-flex">
              <button
                type="button"
                aria-label={`${label} info`}
                className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-zinc-300 bg-white text-[10px] font-semibold normal-case leading-none text-zinc-500 transition-colors hover:border-zinc-400 hover:text-zinc-700"
              >
                i
              </button>
              <span
                className={cn(
                  "pointer-events-none absolute left-1/2 top-full z-[200] mt-2 hidden w-max max-w-[280px] -translate-x-1/2 whitespace-normal rounded-xl border border-zinc-200 bg-white px-4 py-2 text-center text-sm font-medium normal-case leading-relaxed text-zinc-700 shadow-lg group-hover:block group-focus-within:block",
                  valueTooltipPositionClassName
                )}
              >
                {valueTooltip}
              </span>
            </span>
          ) : null}
        </span>
      </p>
      <div className="mt-2 flex items-end gap-2">
        <span className="font-mono text-3xl font-bold tabular-nums text-zinc-900">
          {value}
        </span>
        {showDelta && (
          <span
            className={cn(
              "mb-0.5 text-xs font-medium",
              isPositive ? "text-emerald-600" : "text-rose-500"
            )}
          >
            {isPositive ? "+" : ""}
            {delta!.toFixed(1)}%
          </span>
        )}
      </div>
      {subText && (
        <p className="mt-1 text-xs text-zinc-400">{subText}</p>
      )}
    </div>
  );
}
