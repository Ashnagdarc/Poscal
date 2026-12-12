import { HatchFill } from "@/components/poscal/hatch-fill";
import { cn } from "@/lib/utils";

export type GhostBarDatum = {
  label: string;
  value: number;
};

/** Tall enough that a month with no P&L can still hold its label inside it. */
const MIN_BAR_PX = 44;

/**
 * Monthly P&L as outlined hatched capsules. The newest period is always solid ink so the
 * eye lands on the current month, and it grows a mint cap only when that month actually
 * traded. Bars grow from the zero line, which moves so negative months hang below it
 * instead of being clipped, and every period keeps a capsule so the series reads as
 * six months whether or not all six traded.
 */
export function GhostBarChart({
  data,
  height = 120,
  formatValue = (value) => String(value),
  className,
}: {
  data: GhostBarDatum[];
  height?: number;
  formatValue?: (value: number) => string;
  className?: string;
}) {
  const maxGain = Math.max(0, ...data.map((d) => d.value));
  const maxLoss = Math.max(0, ...data.map((d) => -d.value));
  const span = maxGain + maxLoss || 1;
  const gainArea = (maxGain / span) * 100;
  const currentIndex = data.length - 1;

  const summary = data
    .map((d) => `${d.label} ${formatValue(d.value)}`)
    .join(", ");

  return (
    <div
      role="img"
      aria-label={`Net P&L by month: ${summary}`}
      className={cn("w-full", className)}
    >
      <div className="relative" style={{ height }}>
        <div
          aria-hidden
          className="absolute inset-x-0 h-px bg-border"
          style={{ top: `${gainArea}%`, opacity: maxLoss > 0 ? 1 : 0 }}
        />
        <div className="flex h-full items-stretch gap-2">
          {data.map((datum, index) => {
            const isCurrent = index === currentIndex;
            const negative = datum.value < 0;
            const magnitude = negative ? -datum.value : datum.value;
            const filled = isCurrent;
            const share = negative
              ? (magnitude / (maxLoss || 1)) * (100 - gainArea)
              : (magnitude / (maxGain || 1)) * gainArea;

            return (
              <div key={datum.label} className="relative flex-1">
                <div
                  aria-hidden
                  className={cn(
                    "absolute inset-x-0 overflow-hidden rounded-[0.9rem]",
                    filled
                      ? "bg-ink-surface"
                      : magnitude > 0
                        ? "border border-foreground/25"
                        : "border border-border",
                  )}
                  style={
                    negative
                      ? {
                          top: `${gainArea}%`,
                          height: `${share}%`,
                          minHeight: MIN_BAR_PX,
                        }
                      : {
                          bottom: `${100 - gainArea}%`,
                          height: `${share}%`,
                          minHeight: MIN_BAR_PX,
                        }
                  }
                >
                  {magnitude > 0 && !filled ? <HatchFill /> : null}
                  {filled && magnitude > 0 ? (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute inset-x-0 h-[24%] min-h-2 bg-mint",
                        negative ? "bottom-0 rounded-b-[0.9rem]" : "top-0 rounded-t-[0.9rem]",
                      )}
                    />
                  ) : null}
                  <span
                    className={cn(
                      "absolute inset-x-0 text-center text-[11px] font-medium",
                      negative ? "top-1.5" : "bottom-1.5",
                      filled
                        ? "text-ink-surface-foreground"
                        : magnitude > 0
                          ? "text-foreground"
                          : "text-muted-foreground",
                    )}
                  >
                    {datum.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
