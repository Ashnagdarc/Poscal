import { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import {
  addDays,
  endOfDay,
  format,
  formatDistanceToNow,
  isSameDay,
  startOfDay,
  startOfISOWeek,
} from "date-fns";
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "../../convex/_generated/api";
import { useCurrency } from "@/contexts/CurrencyContext";
import {
  currencyLabel,
  dayKind,
  defaultCurrencyFilter,
  formatZoneClock,
  impactSummary,
  impactTone,
  isForexFactoryDetailUrl,
  nextUpEvent,
  releaseVerdict,
  shortRelative,
  timeBlocks,
  toneLabel,
  visibleCurrencies,
  type ImpactTone,
  type ReleaseBlock,
} from "@/lib/calendarRelease";
import { cn } from "@/lib/utils";

type ImpactFilter = "all" | "high" | "medium" | "low";

/** "auto" follows the account currency, "all" ignores currency entirely. */
type CurrencyChoice = "auto" | "all" | string;

type CalendarEvent = {
  id: string;
  country: string;
  event: string;
  impact: string;
  scheduledAtMs: number;
  actual: string | null;
  estimate: string | null;
  previous: string | null;
  unit: string | null;
  detailUrl?: string | null;
};

const RELEASED_PAGE = 6;

/** Three days, centered on the selection, so the strip is the same width on every phone. */
const visibleDaysFor = (selected: Date) =>
  [-1, 0, 1].map((offset) => addDays(selected, offset));

const loadedRangeFor = (selected: Date) => {
  const weekStart = startOfISOWeek(selected);
  return {
    fromMs: startOfDay(addDays(weekStart, -1)).getTime(),
    toMs: endOfDay(addDays(weekStart, 7)).getTime(),
  };
};

const formatValue = (value: string | null, unit: string | null) => {
  if (!value) return "—";
  return unit ? `${value}${unit}` : value;
};

const timerParts = (label: string) => {
  if (label.startsWith("In ")) return { kicker: "In", value: label.slice(3) };
  if (label.endsWith(" ago")) return { kicker: null, value: label };
  return { kicker: null, value: label };
};

const dotClass = (tone: ImpactTone) => {
  switch (tone) {
    case "high":
      return "bg-destructive";
    case "medium":
      return "bg-amber-500";
    case "holiday":
      return "bg-sky-500";
    case "low":
      return "bg-muted-foreground/50";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
};

/** Stays inside the entrance stagger without letting a long day crawl in. */
const stagger = (index: number) => ({ animationDelay: `${Math.min(index, 8) * 45}ms` });

const Chip = ({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count?: number;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      "flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors",
      active
        ? "bg-secondary text-foreground ring-1 ring-brand/40"
        : "text-muted-foreground hover:text-foreground",
    )}
  >
    <span className="truncate">{label}</span>
    {count === undefined ? null : (
      <span className="tabular-nums font-medium text-muted-foreground">{count}</span>
    )}
  </button>
);

const ReleaseFigures = ({ event, className }: { event: CalendarEvent; className?: string }) => {
  const tone = impactTone(event.impact);
  const verdict = releaseVerdict(event.actual, event.estimate);
  const detailUrl = isForexFactoryDetailUrl(event.detailUrl) ? event.detailUrl : null;

  if (tone === "holiday") {
    return (
      <p className={cn("text-[13px] leading-relaxed text-muted-foreground", className)}>
        {impactSummary(tone)}
      </p>
    );
  }

  const figures = [
    { label: "Actual", value: formatValue(event.actual, event.unit), primary: true },
    { label: "Forecast", value: formatValue(event.estimate, event.unit), primary: false },
    { label: "Previous", value: formatValue(event.previous, event.unit), primary: false },
  ] as const;

  return (
    <div className={cn("space-y-2", className)}>
      <dl className="grid grid-cols-3 gap-2">
        {figures.map((figure) => (
          <div key={figure.label} className="min-w-0">
            <dt className="text-[13px] font-medium text-muted-foreground">{figure.label}</dt>
            <dd
              className={cn(
                "mt-0.5 break-words tabular-nums text-foreground",
                figure.primary ? "text-base font-semibold" : "text-sm font-medium text-foreground/80",
              )}
            >
              {figure.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 text-[13px] leading-relaxed text-muted-foreground">{impactSummary(tone)}</p>
        {verdict ? <p className="text-[13px] font-semibold text-foreground">{verdict}</p> : null}
      </div>
      {detailUrl ? (
        <a
          href={detailUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand"
        >
          More on Forex Factory
          <ArrowUpRight className="h-4 w-4" aria-hidden />
        </a>
      ) : null}
    </div>
  );
};

/**
 * One release, read the same way whether it has printed or not: the number that
 * is known sits in the right column, so a scan of the column answers the question.
 */
const ReleaseRow = ({
  item,
  released,
  open,
  onToggle,
}: {
  item: CalendarEvent;
  released: boolean;
  open: boolean;
  onToggle: () => void;
}) => {
  const tone = impactTone(item.impact);
  const verdict = releaseVerdict(item.actual, item.estimate);
  const headline = released
    ? formatValue(item.actual, item.unit)
    : item.estimate
      ? `${item.estimate}${item.unit ?? ""}`
      : null;

  return (
    <li className="border-b border-border/50 last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-3 text-left"
      >
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
            <span className="font-semibold text-foreground">{item.country}</span>
            <span
              className={cn("h-1.5 w-1.5 rounded-full", dotClass(tone))}
              aria-hidden
            />
            <span>{toneLabel(tone)}</span>
          </span>
          <span className="mt-1 block break-words text-sm font-medium leading-snug text-foreground">
            {item.event}
          </span>
          {released ? (
            <span className="mt-1 block text-[13px] text-muted-foreground">
              {verdict ?? (item.estimate ? `Forecast ${item.estimate}${item.unit ?? ""}` : "No forecast")}
              {item.previous ? ` · Previous ${item.previous}${item.unit ?? ""}` : ""}
            </span>
          ) : item.previous ? (
            <span className="mt-1 block text-[13px] text-muted-foreground">
              Previous {item.previous}{item.unit ?? ""}
            </span>
          ) : null}
        </span>
        <span className="text-right">
          <span
            className={cn(
              "block break-words tabular-nums",
              released ? "text-base font-semibold text-foreground" : "text-sm font-medium text-foreground/80",
            )}
          >
            {headline ?? "—"}
          </span>
        </span>
      </button>
      {open ? (
        <div className="pb-3">
          <ReleaseFigures event={item} />
        </div>
      ) : null}
    </li>
  );
};

const News = () => {
  const [impact, setImpact] = useState<ImpactFilter>("all");
  const [currencyChoice, setCurrencyChoice] = useState<CurrencyChoice>("auto");
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [releasedCount, setReleasedCount] = useState(RELEASED_PAGE);
  const pulling = useRef(false);
  const refreshCalendar = useAction(api.news.refreshCalendar);
  const { currency: accountCurrency } = useCurrency();

  const range = useMemo(() => loadedRangeFor(selectedDay), [selectedDay]);
  const visibleDays = useMemo(() => visibleDaysFor(selectedDay), [selectedDay]);

  const events = useQuery(api.news.listEvents, {
    fromMs: range.fromMs,
    toMs: range.toMs,
    impact: null,
    country: null,
  });
  const ingestState = useQuery(api.news.getIngestState, {});

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // One pull per visit. The cron owns the ingest schedule, and the live query
  // above already pushes a corrected week into this tab the moment a pass writes it.
  useEffect(() => {
    const pull = async () => {
      if (pulling.current) return;
      pulling.current = true;
      try {
        await refreshCalendar({ force: false });
        setNowMs(Date.now());
      } catch {
        // The last events stay on screen. The ingest row records a delayed update.
      } finally {
        pulling.current = false;
      }
    };

    void pull();
  }, [refreshCalendar]);

  useEffect(() => {
    setExpandedId(null);
    setReleasedCount(RELEASED_PAGE);
  }, [selectedDay, impact, currencyChoice]);

  const handleRefresh = async () => {
    if (pulling.current) return;
    pulling.current = true;
    setRefreshing(true);
    try {
      await refreshCalendar({ force: true });
      setNowMs(Date.now());
    } catch {
      // Same as the automatic pull: keep the current list.
    } finally {
      pulling.current = false;
      setRefreshing(false);
    }
  };

  const dayRows = useMemo(
    () =>
      ((events ?? []) as CalendarEvent[]).filter((event) =>
        isSameDay(event.scheduledAtMs, selectedDay),
      ),
    [events, selectedDay],
  );

  const currencies = useMemo(() => visibleCurrencies(dayRows), [dayRows]);
  const activeCurrency =
    currencyChoice === "auto"
      ? defaultCurrencyFilter(currencies, accountCurrency.code)
      : currencyChoice === "all"
        ? null
        : currencyChoice;

  const dayCounts = useMemo(() => {
    const rows = (events ?? []) as CalendarEvent[];
    return visibleDays.map((day) => ({
      day,
      highCount: rows.filter(
        (event) => isSameDay(event.scheduledAtMs, day) && impactTone(event.impact) === "high",
      ).length,
    }));
  }, [events, visibleDays]);

  const filteredDayEvents = useMemo(() => {
    return dayRows.filter((event) => {
      if (activeCurrency && event.country.trim().toUpperCase() !== activeCurrency) return false;
      if (impact === "all") return true;
      const tone = impactTone(event.impact);
      if (impact === "low") return tone === "low" || tone === "holiday";
      return tone === impact;
    });
  }, [activeCurrency, dayRows, impact]);

  const impactCounts = useMemo(() => {
    const rows = dayRows.filter(
      (event) => !activeCurrency || event.country.trim().toUpperCase() === activeCurrency,
    );
    return {
      all: rows.length,
      high: rows.filter((row) => impactTone(row.impact) === "high").length,
      medium: rows.filter((row) => impactTone(row.impact) === "medium").length,
      low: rows.filter((row) => {
        const tone = impactTone(row.impact);
        return tone === "low" || tone === "holiday";
      }).length,
    };
  }, [activeCurrency, dayRows]);

  const featured = nextUpEvent(filteredDayEvents, nowMs, activeCurrency);
  const rest = featured
    ? filteredDayEvents.filter((event) => event.id !== featured.id)
    : filteredDayEvents;
  const upcomingBlocks = timeBlocks(rest.filter((event) => event.scheduledAtMs > nowMs));
  const releasedAll = rest
    .filter((event) => event.scheduledAtMs <= nowMs)
    .sort((a, b) => b.scheduledAtMs - a.scheduledAtMs);
  const releasedBlocks = timeBlocks(releasedAll.slice(0, releasedCount));
  const hiddenReleased = Math.max(releasedAll.length - releasedCount, 0);

  const featuredTimer = featured ? timerParts(shortRelative(featured.scheduledAtMs, nowMs)) : null;
  const isLoading = events === undefined;
  const isToday = dayKind(selectedDay.getTime(), nowMs) === "today";

  const shiftDay = (delta: number) => {
    setSelectedDay((day) => startOfDay(addDays(day, delta)));
  };

  const goToToday = () => {
    setSelectedDay(startOfDay(new Date()));
  };

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col overflow-x-clip bg-background">
      <PageHeader
        title="Calendar"
        subtitle="Economic releases"
        className="px-4 sm:px-6 lg:px-8"
        containerClassName="lg:max-w-5xl"
        icon={<CalendarDays className="h-5 w-5" />}
        actions={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 rounded-xl"
            aria-label="Refresh calendar"
            onClick={handleRefresh}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>
        }
      />

      <main
        id="main-content"
        className="mx-auto w-full min-w-0 max-w-2xl flex-1 space-y-5 px-4 pb-8 sm:px-6 md:max-w-3xl lg:max-w-5xl lg:px-8"
      >
        <p className="text-[13px] text-muted-foreground">
          Forex Factory
          {ingestState?.lastIngestAtMs
            ? ` · updated ${formatDistanceToNow(ingestState.lastIngestAtMs, { addSuffix: true })}`
            : ""}
          {ingestState?.hasError ? " · update delayed" : ""}
        </p>

        <section className="space-y-3">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-xl"
              aria-label="Previous day"
              onClick={() => shiftDay(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0 flex-1 text-center">
              <p className="truncate font-display text-base font-semibold text-foreground">
                {isToday ? "Today" : format(selectedDay, "EEEE")}
              </p>
              <p className="truncate text-[13px] text-muted-foreground">
                {format(visibleDays[0], "MMM d")} – {format(visibleDays[2], "MMM d")}
              </p>
            </div>
            <div className="flex shrink-0 items-center">
              {!isToday ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-11 rounded-xl px-2.5 text-[13px]"
                  onClick={goToToday}
                >
                  Today
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-11 w-11 rounded-xl"
                aria-label="Next day"
                onClick={() => shiftDay(1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {dayCounts.map(({ day, highCount }) => {
              const selected = isSameDay(day, selectedDay);
              const today = isSameDay(day, nowMs);
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => setSelectedDay(startOfDay(day))}
                  className={cn(
                    "flex min-h-16 min-w-0 flex-col items-center justify-center rounded-2xl px-2 py-2 ring-1 transition-colors",
                    selected
                      ? "bg-secondary text-foreground ring-brand"
                      : "bg-secondary/60 text-muted-foreground ring-transparent hover:text-foreground",
                    !selected && today && "ring-brand/40",
                  )}
                  aria-pressed={selected}
                  aria-current={today ? "date" : undefined}
                  aria-label={format(day, "EEEE, MMMM d")}
                >
                  <span className="text-[13px] font-semibold uppercase">
                    {format(day, "EEE")}
                  </span>
                  <span
                    className={cn(
                      "font-display text-lg font-semibold tabular-nums",
                      selected ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {format(day, "d")}
                  </span>
                  <span className="mt-0.5 text-[13px] font-medium tabular-nums text-destructive">
                    {highCount > 0 ? `${highCount} high` : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="space-y-2">
          <div
            className="flex gap-1 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="group"
            aria-label="Filter by currency"
          >
            <Chip
              active={activeCurrency === null}
              onClick={() => setCurrencyChoice("all")}
              label="All currencies"
            />
            {currencies.map((row) => (
              <Chip
                key={row.country}
                active={activeCurrency === row.country}
                onClick={() => setCurrencyChoice(row.country)}
                label={row.country}
                count={row.highCount > 0 ? row.highCount : row.count}
              />
            ))}
          </div>
          <div
            className="flex gap-1 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="group"
            aria-label="Filter by impact"
          >
            {(
              [
                { id: "all", label: "All impact", count: impactCounts.all },
                { id: "high", label: "High", count: impactCounts.high },
                { id: "medium", label: "Medium", count: impactCounts.medium },
                { id: "low", label: "Low", count: impactCounts.low },
              ] as const
            ).map((filter) => (
              <Chip
                key={filter.id}
                active={impact === filter.id}
                onClick={() => setImpact(filter.id)}
                label={filter.label}
                count={isLoading ? undefined : filter.count}
              />
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-52 w-full rounded-3xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : filteredDayEvents.length === 0 ? (
          <div className="px-2 py-16 text-center">
            <p className="font-medium text-foreground">No releases</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">
              {impact === "all"
                ? activeCurrency
                  ? `Nothing is scheduled for ${activeCurrency} on this day.`
                  : "Nothing is scheduled for this day."
                : `No ${impact} impact releases in this view.`}
            </p>
            {dayRows.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                className="mt-3 h-11 rounded-xl text-sm text-brand"
                onClick={() => {
                  setImpact("all");
                  setCurrencyChoice("all");
                }}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-8">
            {featured ? (
              <article className="rounded-3xl bg-secondary px-4 py-4 sm:px-5">
                <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-brand">
                  {featured.scheduledAtMs > nowMs ? "Up next" : "Last print"}
                </p>
                <div className="mt-2 flex items-end gap-3">
                  <p className="font-display text-3xl font-semibold leading-none tracking-tight tabular-nums text-foreground">
                    {featuredTimer?.value}
                  </p>
                  {featuredTimer?.kicker ? (
                    <p className="pb-1 text-[13px] font-medium text-muted-foreground">
                      {featuredTimer.kicker.toLowerCase()}
                    </p>
                  ) : null}
                </div>
                <h2 className="mt-3 break-words font-display text-xl font-semibold leading-snug text-foreground">
                  {featured.event}
                </h2>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">{featured.country}</span>
                  <span className="mx-1.5 text-border" aria-hidden>
                    ·
                  </span>
                  {currencyLabel(featured.country)}
                  <span className="mx-1.5 text-border" aria-hidden>
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={cn("h-1.5 w-1.5 rounded-full", dotClass(impactTone(featured.impact)))}
                      aria-hidden
                    />
                    {toneLabel(impactTone(featured.impact))}
                  </span>
                </p>
                <p className="mt-1 text-[13px] tabular-nums text-muted-foreground">
                  {format(featured.scheduledAtMs, "HH:mm")} local ·{" "}
                  {formatZoneClock(featured.scheduledAtMs, "America/New_York")} ET
                </p>
                <ReleaseFigures event={featured} className="mt-4 border-t border-border/60 pt-3" />
              </article>
            ) : null}

            {upcomingBlocks.length > 0 ? (
              <section className="space-y-4" aria-label="Still to come">
                {upcomingBlocks.map((block, index) => (
                  <ReleaseBlockView
                    key={block.key}
                    block={block}
                    released={false}
                    nowMs={nowMs}
                    staggerIndex={index}
                    expandedId={expandedId}
                    onToggle={(id) => setExpandedId(id === expandedId ? null : id)}
                  />
                ))}
              </section>
            ) : null}

            {releasedBlocks.length > 0 ? (
              <section className="space-y-4" aria-label="Released">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold text-foreground">Released</h2>
                  <p className="text-[13px] tabular-nums text-muted-foreground">
                    {releasedAll.length + (featured && featured.scheduledAtMs <= nowMs ? 1 : 0)} printed
                  </p>
                </div>
                {releasedBlocks.map((block, index) => (
                  <ReleaseBlockView
                    key={block.key}
                    block={block}
                    released
                    nowMs={nowMs}
                    staggerIndex={index}
                    expandedId={expandedId}
                    onToggle={(id) => setExpandedId(id === expandedId ? null : id)}
                  />
                ))}
                {hiddenReleased > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 w-full rounded-xl text-sm text-muted-foreground"
                    onClick={() => setReleasedCount((count) => count + RELEASED_PAGE)}
                  >
                    Show {hiddenReleased} more released
                  </Button>
                ) : null}
              </section>
            ) : null}
          </div>
        )}
      </main>
    </div>
  );
};

const ReleaseBlockView = ({
  block,
  released,
  nowMs,
  staggerIndex,
  expandedId,
  onToggle,
}: {
  block: ReleaseBlock<CalendarEvent>;
  released: boolean;
  nowMs: number;
  staggerIndex: number;
  expandedId: string | null;
  onToggle: (id: string) => void;
}) => (
  <div
    className="animate-in fade-in slide-in-from-bottom-1 duration-300 motion-reduce:animate-none"
    style={stagger(staggerIndex)}
  >
    <div className="flex items-baseline gap-2">
      <p className="font-display text-sm font-semibold tabular-nums text-foreground">
        {format(block.atMs, "HH:mm")}
      </p>
      <p className="text-[13px] font-medium tabular-nums text-brand">
        {shortRelative(block.atMs, nowMs)}
      </p>
      <p className="ml-auto text-[13px] text-muted-foreground">
        {toneLabel(block.tone)}
        <span className={cn("ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle", dotClass(block.tone))} aria-hidden />
      </p>
    </div>
    <ul className="mt-1">
      {block.events.map((item) => (
        <ReleaseRow
          key={item.id}
          item={item}
          released={released}
          open={expandedId === item.id}
          onToggle={() => onToggle(item.id)}
        />
      ))}
    </ul>
  </div>
);

export default News;
