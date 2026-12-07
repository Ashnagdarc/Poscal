import { useId, useState } from "react";
import { cn } from "@/lib/utils";

export type AreaTrendPoint = {
  label: string;
  value: number;
};

const PAD_TOP = 8;
const PAD_BOTTOM = 4;

/**
 * Mint trend line with a gradient area and a pointer-tracked focus dot.
 * The path is drawn in a non-uniformly scaled viewBox with a non-scaling stroke,
 * while the dot and rule are positioned in CSS so neither is distorted.
 */
export function AreaTrend({
  data,
  height = 180,
  formatValue = (value) => String(value),
  baseline,
  className,
}: {
  data: AreaTrendPoint[];
  height?: number;
  formatValue?: (value: number) => string;
  /** Draws a dashed reference line at this value, e.g. the starting balance. */
  baseline?: number;
  className?: string;
}) {
  const [focus, setFocus] = useState<number | null>(null);
  const gradientId = `poscal-area-${useId().replace(/:/g, "")}`;

  if (data.length === 0) return null;

  const values = data.map((d) => d.value);
  const domain = baseline === undefined ? values : [...values, baseline];
  let min = Math.min(...domain);
  let max = Math.max(...domain);
  // A flat series has no spread to scale against, so centre it rather than pinning it to an edge.
  if (max === min) {
    min -= 1;
    max += 1;
  }
  const range = max - min;

  const x = (index: number) =>
    data.length === 1 ? 50 : (index / (data.length - 1)) * 100;
  const y = (value: number) =>
    PAD_TOP + (1 - (value - min) / range) * (100 - PAD_TOP - PAD_BOTTOM);

  const line = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(d.value)}`).join(" ");
  const area = `${line} L${x(data.length - 1)},100 L${x(0)},100 Z`;
  const summary = data.map((d) => `${d.label} ${formatValue(d.value)}`).join(", ");

  const active = focus === null ? null : data[focus];

  return (
    <div
      className={cn("relative w-full touch-none select-none", className)}
      style={{ height }}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
        const index = Math.round(ratio * (data.length - 1));
        setFocus(Math.min(Math.max(index, 0), data.length - 1));
      }}
      onPointerLeave={() => setFocus(null)}
    >
      <svg
        role="img"
        aria-label={`Cumulative P&L: ${summary}`}
        className="h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--mint))" stopOpacity="0.42" />
            <stop offset="100%" stopColor="hsl(var(--mint))" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gradientId})`} />
        {baseline !== undefined ? (
          <path
            d={`M0,${y(baseline)} L100,${y(baseline)}`}
            fill="none"
            stroke="hsl(var(--foreground))"
            strokeOpacity={0.3}
            strokeWidth={1}
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        <path
          d={line}
          fill="none"
          stroke="hsl(var(--mint))"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {focus !== null && active ? (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-px bg-foreground/20"
            style={{ left: `${x(focus)}%` }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-mint ring-2 ring-background"
            style={{ left: `${x(focus)}%`, top: `${y(active.value)}%` }}
          />
          <span
            className="pointer-events-none absolute -translate-x-1/2 rounded-full bg-ink-surface px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-ink-surface-foreground tabular-nums"
            style={{ left: `${x(focus)}%`, top: `${Math.max(y(active.value) - 14, 0)}%` }}
          >
            {formatValue(active.value)}
          </span>
        </>
      ) : null}
    </div>
  );
}
