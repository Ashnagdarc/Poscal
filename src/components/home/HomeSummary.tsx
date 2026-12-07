import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CalendarPlus, Compass, Fingerprint } from "lucide-react";

import { GhostBarChart } from "@/components/poscal/ghost-bar-chart";
import { MetricCard } from "@/components/ui/metric-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrency } from "@/contexts/CurrencyContext";
import { useJournal } from "@/contexts/JournalContext";
import { useJournalMonthlySeries } from "@/hooks/queries/use-journal-monthly-series";
import { formatJournalMoney } from "@/lib/journalAnalytics";
import { detectBrowserTimeZone } from "@/lib/timezones";

const headingClassName =
  "font-display text-[32px] font-bold leading-[1.12] tracking-[-0.025em] text-foreground";

const cardClassName =
  "flex items-center gap-3 rounded-[1.75rem] bg-card px-5 py-5 text-left shadow-soft transition active:scale-[0.99]";

/** Quiet prompt card used for the states that have no numbers to show. */
function PromptCard({
  icon,
  title,
  body,
  to,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  to: string;
}) {
  return (
    <Link to={to} className={cardClassName}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mint text-mint-foreground">
        {icon}
      </span>
      <span>
        <span className="block text-[15px] font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-[13px] text-muted-foreground">{body}</span>
      </span>
    </Link>
  );
}

/**
 * Home, in the reference's two tones: the field carries the greeting and the
 * six-month trend, the ink block underneath carries the shortcuts. The
 * monthly-goal bar that also lives in the ink block is absent until the goal
 * field exists on the backend.
 */
export function HomeSummary() {
  const { user } = useAuth();
  const { activeJournalId, isLoading: journalsLoading, needsOnboarding } = useJournal();
  const { currency } = useCurrency();
  const timeZone = useMemo(
    () => localStorage.getItem("preferredTimezone") || detectBrowserTimeZone(),
    [],
  );
  const { months, isLoading } = useJournalMonthlySeries({ timeZone });

  const firstName = user?.full_name?.trim().split(/\s+/)[0]?.slice(0, 32);
  const current = months[months.length - 1];
  const previous = months[months.length - 2];
  const closedInWindow = months.reduce((total, month) => total + month.closedTrades, 0);
  const monthDelta = (current?.netPnl ?? 0) - (previous?.netPnl ?? 0);
  const summaryLoading = journalsLoading || isLoading || !activeJournalId;
  /**
   * P&L, not the closed-trade count, decides whether there is a story to tell:
   * the calendar query deployed on production reports profit without a matching
   * count, so the count alone would hide real history.
   */
  const hasWindowActivity = months.some((month) => month.netPnl !== 0 || month.closedTrades > 0);

  const headline = !user?.id ? (
    <>
      Your trading summary <em className="font-semibold italic">lives</em> here.
    </>
  ) : firstName ? (
    <>
      Hi {firstName}, <em className="font-semibold italic">here&rsquo;s</em> your trading summary.
    </>
  ) : (
    <>
      Here&rsquo;s your <em className="font-semibold italic">trading</em> summary.
    </>
  );

  let lightBody: ReactNode;
  if (!user?.id) {
    lightBody = (
      <PromptCard
        icon={<Fingerprint className="h-5 w-5" />}
        title="Sign in to see it"
        body="Six months of net P&L, plus your journal, calendar and performance."
        to="/signin?returnTo=/"
      />
    );
  } else if (summaryLoading) {
    lightBody = <Skeleton className="h-44 w-full rounded-[1.75rem]" />;
  } else if (needsOnboarding) {
    lightBody = (
      <PromptCard
        icon={<Compass className="h-5 w-5" />}
        title="Add a trading account"
        body="Name it and set its balance to start tracking your months."
        to="/journal"
      />
    );
  } else if (!hasWindowActivity) {
    lightBody = (
      <PromptCard
        icon={<CalendarPlus className="h-5 w-5" />}
        title="No closed trades yet"
        body="Log a trade and your monthly summary appears here."
        to="/journal"
      />
    );
  } else {
    lightBody = (
      <>
        <GhostBarChart
          data={months.map((month) => ({ label: month.label, value: month.netPnl }))}
          formatValue={(value) => formatJournalMoney(value, currency.symbol)}
        />

        <div className="mt-5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] text-muted-foreground">
              {current?.label} &middot; Net profit
            </p>
            <p className="mt-1 font-display text-[32px] font-bold leading-none tracking-[-0.025em] tabular-nums text-foreground">
              {formatJournalMoney(current?.netPnl ?? 0, currency.symbol)}
            </p>
          </div>
          {previous && monthDelta !== 0 ? (
            <p className="shrink-0 pb-1 text-[12px] text-muted-foreground tabular-nums">
              {formatJournalMoney(monthDelta, currency.symbol)} vs {previous.label}
            </p>
          ) : null}
        </div>
      </>
    );
  }

  // Tiles show a number once there is one, and an action for as long as there is not.
  const isGuest = !user?.id;
  const showTradeCount = !isGuest && !summaryLoading && closedInWindow > 0;

  return (
    <section className="flex flex-1 flex-col">
      <h1 className={headingClassName}>{headline}</h1>

      <div className="mt-6">{lightBody}</div>

      <div className="mt-8 -mx-6 flex flex-1 flex-col bg-ink-surface px-6 pb-8 pt-7">
        <div className="grid grid-cols-2 gap-3">
          <MetricCard
            tone="ink"
            label="Position size"
            value={<span className="text-[17px] font-bold text-mint">Calculate</span>}
            to="/calculator"
          />
          <MetricCard
            tone="ink"
            label={isGuest ? "Welcome tour" : "Journal"}
            value={
              showTradeCount ? (
                <span className="whitespace-nowrap text-[24px]">
                  {closedInWindow} trade{closedInWindow === 1 ? "" : "s"}
                </span>
              ) : (
                <span className="text-[17px] font-bold text-mint">
                  {isGuest ? "Start here" : hasWindowActivity ? "Open" : "Log a trade"}
                </span>
              )
            }
            hint={showTradeCount ? "Last 6 months" : undefined}
            to={isGuest ? "/welcome" : "/journal"}
          />
        </div>
      </div>
    </section>
  );
}
