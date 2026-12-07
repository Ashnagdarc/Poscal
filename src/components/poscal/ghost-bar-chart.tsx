import { HatchFill } from "@/components/poscal/hatch-fill";
import { cn } from "@/lib/utils";

export type GhostBarDatum = {
  label: string;
  value: number;
};

/**
 * Monthly P&L as outlined hatched bars, with only the newest period filled.
 * The zero line moves so negative months hang below it instead of being clipped.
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
          style={{ top: `${gainArea}%` }}
        />
        <div className="flex h-full items-stretch gap-2">
          {data.map((datum, index) => {
            const isCurrent = index === currentIndex;
            const negative = datum.value < 0;
            const magnitude = negative ? -datum.value : datum.value;
            const share = negative
              ? (magnitude / (maxLoss || 1)) * (100 - gainArea)
              : (magnitude / (maxGain || 1)) * gainArea;

            return (
              <div key={datum.label} className="relative flex-1">
                {magnitude > 0 ? (
                  <div
                    aria-hidden
                    className={cn(
                      "absolute inset-x-0 overflow-hidden",
                      negative ? "rounded-b-md" : "rounded-t-md",
                      isCurrent
                        ? "bg-ink-surface"
                        : "border border-foreground/25",
                    )}
                    style={{
                      top: negative ? `${gainArea}%` : `${gainArea - share}%`,
                      height: `${share}%`,
                    }}
                  >
                    {!isCurrent ? <HatchFill /> : null}
                    {isCurrent ? (
                      <span
                        aria-hidden
                        className={cn(
                          "absolute inset-x-0 h-[24%] min-h-2 bg-mint",
                          negative ? "bottom-0 rounded-b-md" : "top-0 rounded-t-md",
                        )}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div aria-hidden className="mt-2 flex gap-2">
        {data.map((datum, index) => (
          <span
            key={datum.label}
            className={cn(
              "flex-1 text-center text-[11px] font-medium",
              index === currentIndex ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {datum.label}
          </span>
        ))}
      </div>
    </div>
  );
}
