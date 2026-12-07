import { cn } from "@/lib/utils";

type Anchor = "bottom-right" | "bottom-left" | "top-right" | "top-left";

const anchorPoint: Record<Anchor, string> = {
  "bottom-right": "100% 100%",
  "bottom-left": "0% 100%",
  "top-right": "100% 0%",
  "top-left": "0% 0%",
};

/**
 * Concentric rings anchored to a corner. A repeating radial gradient is used rather
 * than fixed SVG circles so the spacing stays correct when the card resizes.
 */
export function RingWatermark({
  anchor = "bottom-right",
  spacing = 26,
  thickness = 1,
  color = "currentColor",
  className,
}: {
  anchor?: Anchor;
  spacing?: number;
  thickness?: number;
  color?: string;
  className?: string;
}) {
  const point = anchorPoint[anchor];
  const gap = Math.max(spacing - thickness, 1);

  return (
    <span
      aria-hidden
      className={cn("pointer-events-none absolute inset-0", className)}
      style={{
        backgroundImage: `repeating-radial-gradient(circle at ${point}, transparent 0 ${thickness}px, ${color} ${thickness}px ${thickness + gap}px, transparent ${thickness + gap}px ${spacing}px)`,
        maskImage: `radial-gradient(circle at ${point}, black, transparent ${spacing * 6}px)`,
        WebkitMaskImage: `radial-gradient(circle at ${point}, black, transparent ${spacing * 6}px)`,
      }}
    />
  );
}
