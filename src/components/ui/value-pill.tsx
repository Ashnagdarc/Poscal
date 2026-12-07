import { cn } from "@/lib/utils";

export function ValuePill({
  label,
  value,
  variant = "dashed",
  className,
}: {
  label: string;
  value: string;
  variant?: "dashed" | "ink";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "inline-flex items-baseline gap-2 rounded-full px-4 py-2",
        variant === "dashed"
          ? "border border-dashed border-border bg-card text-card-foreground"
          : "bg-ink-surface text-ink-surface-foreground",
        className,
      )}
    >
      <span
        className={cn(
          "text-[11px] font-semibold uppercase tracking-[0.06em]",
          variant === "dashed" ? "text-muted-foreground" : "text-ink-surface-foreground/70",
        )}
      >
        {label}
      </span>
      <span className="font-display text-[15px] font-bold tabular-nums">{value}</span>
    </div>
  );
}
