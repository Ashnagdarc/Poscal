import { cn } from "@/lib/utils";

/** Diagonal stripes, used for the unfilled part of a bar and the goal remainder. */
export function HatchFill({
  colorVar = "--foreground",
  opacity = 0.22,
  gap = 6,
  thickness = 1.5,
  className,
}: {
  colorVar?: string;
  opacity?: number;
  gap?: number;
  thickness?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("absolute inset-0", className)}
      style={{
        backgroundImage: `repeating-linear-gradient(45deg, hsl(var(${colorVar}) / ${opacity}) 0 ${thickness}px, transparent ${thickness}px ${gap}px)`,
      }}
    />
  );
}
