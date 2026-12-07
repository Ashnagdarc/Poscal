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
  "font-display text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-foreground";

const cardClassName =
  "flex items-center gap-3 rounded-[1.75rem] bg-card px-5 py-5 text-left shadow-soft transition active:scale-[0.99]";

/** Quiet prompt card used for the three states that have no numbers to show. */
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
 * Home: last six months of net P&L, this month's result, and the two tiles that
 * used to need a tab each. The monthly-goal bar is absent until the goal field
 * exists on the backend.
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

  if (!user?.id) {
    return (
      <section className="mb-6">
        <p className={headingClassName}>
          Your trading summary <em className="font-semibold italic">lives</em> here.
        </p>
        <div className="mt-4">
          <PromptCard
            icon={<Fingerprint className="h-5 w-5" />}
            title="Sign in to see it"
            body="Six months of net P&L, plus your journal, calendar and performance."
            to="/signin?returnTo=/"
          />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <MetricCard
            label="Position size"
            value={<span className="text-[17px] font-bold text-mint">Calculate</span>}
            to="/calculator"
          />
          <MetricCard
            label="New here"
            value={<span className="text-[17px] font-bold">Take the tour</span>}
            to="/welcome"
          />
        </div>
      </section>
    );
  }

  const greeting = firstName ? (
    <>
      Hi {firstName}, <em className="font-semibold italic">here&rsquo;s</em> your trading summary.
    </>
  ) : (
    <>
      Here&rsquo;s your <em className="font-semibold italic">trading</em> summary.
    </>
  );

  return (
    <section className="mb-6">
      <p className={headingClassName}>{greeting}</p>

      {journalsLoading || isLoading ? (
        <Skeleton className="mt-4 h-44 w-full rounded-[1.75rem]" />
      ) : needsOnboarding ? (
        <div className="mt-4">
          <PromptCard
            icon={<Compass className="h-5 w-5" />}
            title="Add a trading account"
            body="Name it and set its balance to start tracking your months."
            to="/journal"
          />
        </div>
      ) : !activeJournalId ? (
        <Skeleton className="mt-4 h-44 w-full rounded-[1.75rem]" />
      ) : closedInWindow === 0 ? (
        <div className="mt-4">
          <PromptCard
            icon={<CalendarPlus className="h-5 w-5" />}
            title="No closed trades yet"
            body="Log a trade and your monthly summary appears here."
            to="/journal"
          />
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-[1.75rem] bg-card px-5 pb-5 pt-6 shadow-soft">
            <GhostBarChart
              data={months.map((month) => ({ label: month.label, value: month.netPnl }))}
              formatValue={(value) => formatJournalMoney(value, currency.symbol)}
            />

            <div className="mt-5 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] text-muted-foreground">
                  {current?.label} &middot; Net profit
                </p>
                <p className="mt-1 font-display text-[30px] font-bold leading-none tracking-[-0.02em] tabular-nums text-foreground">
                  {formatJournalMoney(current?.netPnl ?? 0, currency.symbol)}
                </p>
              </div>
              {previous && monthDelta !== 0 ? (
                <p className="shrink-0 pb-1 text-[12px] text-muted-foreground tabular-nums">
                  {formatJournalMoney(monthDelta, currency.symbol)} vs {previous.label}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <MetricCard
              label="Position size"
              value={<span className="text-[17px] font-bold text-mint">Calculate</span>}
              to="/calculator"
            />
            <MetricCard
              label="Journal"
              value={
                <span className="whitespace-nowrap text-[24px]">
                  {closedInWindow} trade{closedInWindow === 1 ? "" : "s"}
                </span>
              }
              hint="Last 6 months"
              to="/journal"
            />
          </div>
        </>
      )}
    </section>
  );
}
