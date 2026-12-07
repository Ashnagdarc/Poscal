import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

const sizes = {
  sm: "h-7 w-7",
  md: "h-9 w-9",
} as const;

const iconSizes = {
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
} as const;

export function ArrowChip({
  size = "md",
  className,
  label,
}: {
  size?: keyof typeof sizes;
  className?: string;
  /** Set when the chip carries meaning on its own; otherwise it is decorative. */
  label?: string;
}) {
  return (
    <span
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-chip text-chip-foreground",
        sizes[size],
        className,
      )}
    >
      <ArrowUpRight className={iconSizes[size]} strokeWidth={2.2} />
    </span>
  );
}
