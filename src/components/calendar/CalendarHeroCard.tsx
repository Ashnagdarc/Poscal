import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { toneDotClass } from "./toneDot";
import {
  heroFigures,
  heroHeadline,
  impactSummary,
  impactTone,
  releaseVerdict,
  toneLabel,
} from "@/lib/calendarRelease";

export type CalendarHeroEvent = {
  country: string;
  event: string;
  impact: string;
  scheduledAtMs: number;
  actual: string | null;
  estimate: string | null;
  previous: string | null;
  unit: string | null;
};

/** A day-away release needs its weekday, or "1d until 17:20" is a riddle. */
const releaseClock = (ms: number, nowMs: number) => {
  const sameDay = new Date(ms).toDateString() === new Date(nowMs).toDateString();
  return format(ms, sameDay ? "HH:mm" : "EEE HH:mm");
};

/**
 * The one release worth stopping for. It answers a single question per state: how
 * long until it prints, or what it printed and how that compares.
 */
export const CalendarHeroCard = ({ event, nowMs }: { event: CalendarHeroEvent; nowMs: number }) => {
  const tone = impactTone(event.impact);
  const headline = heroHeadline(event, nowMs, releaseClock(event.scheduledAtMs, nowMs));
  const figures = heroFigures(event);
  const verdict = releaseVerdict(event.actual, event.estimate);
  const hasFoot = figures.length > 0 || Boolean(verdict);

  return (
    <article className="rounded-[1.75rem] bg-card px-5 py-5 shadow-soft sm:px-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="break-words font-display text-xl font-semibold leading-snug text-foreground">
          {event.event}
        </h2>
        <p className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-semibold text-secondary-foreground">
          <span className={cn("h-1.5 w-1.5 rounded-full", toneDotClass(tone))} aria-hidden />
          {event.country} · {toneLabel(tone)}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-2">
        <p className="font-display text-3xl font-semibold leading-none tracking-tight tabular-nums text-foreground">
          {headline.value}
        </p>
        <p className="text-[13px] font-medium text-secondary-foreground">{headline.label}</p>
      </div>

      {hasFoot ? (
        <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 border-t border-border/60 pt-3">
          {verdict ? (
            <p className="text-[13px] font-semibold text-foreground">{verdict}</p>
          ) : null}
          {figures.length > 0 ? (
            <dl className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
              {figures.map((figure) => (
                <div key={figure.label} className="flex min-w-0 items-baseline gap-1.5">
                  <dt className="text-[13px] font-medium text-secondary-foreground">
                    {figure.label}
                  </dt>
                  <dd className="break-words text-sm font-semibold tabular-nums text-foreground">
                    {figure.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      ) : tone === "holiday" ? (
        <p className="mt-3 border-t border-border/60 pt-3 text-[13px] leading-relaxed text-secondary-foreground">
          {impactSummary("holiday")}
        </p>
      ) : null}
    </article>
  );
};
