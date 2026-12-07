import type { ReactNode } from "react";
import { RingWatermark } from "@/components/poscal/ring-watermark";
import { cn } from "@/lib/utils";

const tones = {
  mint: {
    surface: "bg-mint text-mint-foreground",
    watermark: "hsl(var(--ink-surface) / 0.12)",
  },
  ink: {
    surface: "bg-ink-surface text-ink-surface-foreground",
    watermark: "hsl(var(--ink-surface-foreground) / 0.14)",
  },
} as const;

export function HeroCard({
  tone = "ink",
  label,
  value,
  hint,
  accessory,
  children,
  className,
}: {
  tone?: keyof typeof tones;
  label?: ReactNode;
  value?: ReactNode;
  hint?: ReactNode;
  accessory?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative isolate overflow-hidden rounded-[1.75rem] px-6 py-6 shadow-soft",
        tones[tone].surface,
        className,
      )}
    >
      <RingWatermark color={tones[tone].watermark} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          {label ? <p className="text-[13px] font-medium opacity-75">{label}</p> : null}
          {value ? (
            <p className="mt-2 font-display text-[34px] font-bold leading-none tracking-[-0.02em] tabular-nums">
              {value}
            </p>
          ) : null}
          {hint ? <p className="mt-2 text-[13px] opacity-75">{hint}</p> : null}
          {children}
        </div>
        {accessory}
      </div>
    </div>
  );
}
