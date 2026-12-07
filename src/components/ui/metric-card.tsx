import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowChip } from "@/components/ui/arrow-chip";
import { cn } from "@/lib/utils";

type MetricCardProps = {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  /** Internal route — renders the whole tile as one link. */
  to?: string;
  /** External URL — renders the whole tile as one anchor. */
  href?: string;
  onClick?: () => void;
  /** `ink` sits on a dark surface, where `bg-card` would vanish. */
  tone?: "field" | "ink";
  className?: string;
};

export function MetricCard({
  label,
  value,
  hint,
  to,
  href,
  onClick,
  tone = "field",
  className,
}: MetricCardProps) {
  const ink = tone === "ink";

  const body = (
    <>
      <div className="min-w-0">
        <p className={cn("text-[13px] font-medium", ink ? "text-ink-surface-foreground/70" : "text-muted-foreground")}>
          {label}
        </p>
        <p
          className={cn(
            "mt-1.5 font-display text-[28px] font-bold leading-none tracking-[-0.02em] tabular-nums",
            ink ? "text-ink-surface-foreground" : "text-foreground",
          )}
        >
          {value}
        </p>
        {hint ? (
          <p className={cn("mt-2 text-[12px]", ink ? "text-ink-surface-foreground/60" : "text-muted-foreground")}>
            {hint}
          </p>
        ) : null}
      </div>
      <ArrowChip />
    </>
  );

  const surface = cn(
    "flex items-start justify-between gap-3 rounded-[1.75rem] px-5 py-5 text-left",
    "transition-transform duration-200",
    ink
      ? "bg-ink-surface-foreground/[0.07] ring-1 ring-inset ring-ink-surface-foreground/10"
      : "bg-card shadow-soft",
    className,
  );

  const interactive = cn(
    "active:scale-[0.985]",
    ink ? "hover:bg-ink-surface-foreground/10" : "hover:bg-card/80",
  );

  if (to) {
    return (
      <Link to={to} className={cn(surface, interactive)}>
        {body}
      </Link>
    );
  }

  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cn(surface, interactive)}>
        {body}
      </a>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn(surface, interactive)}>
        {body}
      </button>
    );
  }

  return <div className={surface}>{body}</div>;
}
