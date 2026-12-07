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
  className?: string;
};

export function MetricCard({ label, value, hint, to, href, onClick, className }: MetricCardProps) {
  const body = (
    <>
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        <p className="mt-1.5 font-display text-[28px] font-bold leading-none tracking-[-0.02em] tabular-nums">
          {value}
        </p>
        {hint ? <p className="mt-2 text-[12px] text-muted-foreground">{hint}</p> : null}
      </div>
      <ArrowChip />
    </>
  );

  const surface = cn(
    "flex items-start justify-between gap-3 rounded-[1.75rem] bg-card px-5 py-5 text-left",
    "shadow-soft transition-transform duration-200",
    className,
  );

  if (to) {
    return (
      <Link to={to} className={cn(surface, "active:scale-[0.985] hover:bg-card/80")}>
        {body}
      </Link>
    );
  }

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={cn(surface, "active:scale-[0.985] hover:bg-card/80")}
      >
        {body}
      </a>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(surface, "active:scale-[0.985] hover:bg-card/80")}
      >
        {body}
      </button>
    );
  }

  return <div className={surface}>{body}</div>;
}
