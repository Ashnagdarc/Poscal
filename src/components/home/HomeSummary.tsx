import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarPlus, Compass, Fingerprint, Target } from "lucide-react";

import { GhostBarChart } from "@/components/poscal/ghost-bar-chart";
import { HatchFill } from "@/components/poscal/hatch-fill";
import { MetricCard } from "@/components/ui/metric-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrency } from "@/contexts/CurrencyContext";
import { useJournal } from "@/contexts/JournalContext";
import { useJournalMonthlySeries } from "@/hooks/queries/use-journal-monthly-series";
import { formatJournalAmount, formatJournalMoney } from "@/lib/journalAnalytics";
import { detectBrowserTimeZone } from "@/lib/timezones";

const headingClassName =
  "font-display text-[32px] font-bold leading-[1.12] tracking-[-0.025em] text-foreground";

/**
 * The reference's light field: lavender-grey at the top, a mint wash where it meets the
 * ink page, closed off by corners wide enough to read as a card rather than a band.
 * Tailwind v3 cannot apply an opacity modifier to an `hsl(var(--x))` colour, so the wash
 * is an arbitrary gradient value.
 */
const fieldClassName =
  "rounded-b-[2.75rem] bg-[linear-gradient(180deg,hsl(var(--background))_0%,hsl(var(--background))_42%,hsl(var(--mint-soft))_100%)] pb-7 pt-[max(3rem,env(safe-area-inset-top))]";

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

const GOAL_STORAGE_KEY = "monthlyGoalAmount";

const readStoredGoal = (): number | null => {
  const stored = Number(localStorage.getItem(GOAL_STORAGE_KEY));
  return Number.isFinite(stored) && stored > 0 ? stored : null;
};

const inkLabelClassName = "text-[15px] font-medium text-ink-surface-foreground/75";

/**
 * The reference's goal bar: a mint fill, a knob sitting on the boundary, and the
 * unfilled remainder left as stripes. The goal is a personal target, so it lives on the
 * device like `preferredTimezone` does until a profile field exists to carry it.
 */
function MonthlyGoal({
  achieved,
  goal,
  symbol,
  onEdit,
}: {
  achieved: number;
  goal: number;
  symbol: string;
  onEdit: () => void;
}) {
  const ratio = Math.max(0, Math.min(1, achieved / goal));
  const percent = Math.round(ratio * 100);
  const remaining = goal - achieved;

  return (
    <button
      type="button"
      onClick={onEdit}
      className="block w-full text-left transition active:opacity-80"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className={inkLabelClassName}>Monthly goal</p>
        <p className={`${inkLabelClassName} tabular-nums`}>{percent}%</p>
      </div>

      <div
        role="progressbar"
        aria-label="Monthly goal progress"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="relative mt-3.5 h-4 rounded-full bg-ink-surface-foreground/10"
      >
        <HatchFill
          colorVar="--ink-surface-foreground"
          opacity={0.16}
          gap={9}
          thickness={2}
          className="rounded-full"
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-mint"
          style={{ width: `${ratio * 100}%` }}
        />
        <span
          aria-hidden
          className="absolute top-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-surface ring-2 ring-mint/70"
          style={{ left: `${ratio * 100}%` }}
        >
          <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-surface-foreground" />
        </span>
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-3">
        <p className="font-display text-[28px] font-bold leading-none tracking-[-0.02em] tabular-nums text-ink-surface-foreground">
          {formatJournalAmount(goal, symbol)}
        </p>
        <p className="text-[13px] tabular-nums text-ink-surface-foreground/65">
          {remaining > 0
            ? `${formatJournalAmount(remaining, symbol)} remaining`
            : "Goal reached"}
        </p>
      </div>
    </button>
  );
}

function GoalEditor({
  initial,
  symbol,
  onCancel,
  onSave,
}: {
  initial: number | null;
  symbol: string;
  onCancel: () => void;
  onSave: (goal: number | null) => void;
}) {
  const [draft, setDraft] = useState(initial ? String(initial) : "");
  const parsed = Number(draft.trim());
  const valid = draft.trim() === "" || (Number.isFinite(parsed) && parsed > 0);

  return (
    <div>
      <label className={inkLabelClassName} htmlFor="monthly-goal-input">
        Monthly goal ({symbol})
      </label>
      <div className="mt-3 flex items-center gap-2">
        <input
          id="monthly-goal-input"
          autoFocus
          inputMode="decimal"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="2000"
          className="h-12 w-full min-w-0 rounded-2xl bg-ink-surface-foreground/10 px-4 text-[17px] tabular-nums text-ink-surface-foreground outline-none ring-1 ring-inset ring-ink-surface-foreground/15 focus:ring-2 focus:ring-mint"
        />
        <button
          type="button"
          disabled={!valid}
          onClick={() => onSave(valid && draft.trim() !== "" ? parsed : null)}
          className="h-12 shrink-0 rounded-2xl bg-mint px-5 text-[15px] font-semibold text-mint-foreground transition active:scale-95 disabled:opacity-40"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-12 shrink-0 rounded-2xl px-3 text-[15px] font-medium text-ink-surface-foreground/70"
        >
          Cancel
        </button>
      </div>
      {!valid ? (
        <p className="mt-2 text-[12px] text-ink-surface-foreground/60">
          Enter a number above zero, or leave it empty to clear the goal.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Home, in the reference's two tones: a light field card that fades to mint and ends in
 * rounded corners, then the ink page underneath carrying the goal and the shortcuts.
 */
export function HomeSummary({ chrome = null }: { chrome?: ReactNode }) {
  const { user } = useAuth();
  const { activeJournalId, isLoading: journalsLoading, needsOnboarding } = useJournal();
  const { currency } = useCurrency();
  const timeZone = useMemo(
    () => localStorage.getItem("preferredTimezone") || detectBrowserTimeZone(),
    [],
  );
  const { months, isLoading } = useJournalMonthlySeries({ timeZone });
  const [goal, setGoal] = useState<number | null>(readStoredGoal);
  const [editingGoal, setEditingGoal] = useState(false);

  const saveGoal = (next: number | null) => {
    setGoal(next);
    setEditingGoal(false);
    if (next === null) localStorage.removeItem(GOAL_STORAGE_KEY);
    else localStorage.setItem(GOAL_STORAGE_KEY, String(next));
  };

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

        <div className="mt-5">
          <p className="text-[13px] text-muted-foreground">
            {current?.label} &middot; Net profit
          </p>
          <div className="mt-1 flex items-baseline justify-between gap-3">
            <p className="font-display text-[32px] font-bold leading-none tracking-[-0.025em] tabular-nums text-foreground">
              {formatJournalMoney(current?.netPnl ?? 0, currency.symbol)}
            </p>
            {previous && monthDelta !== 0 ? (
              <p className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
                {formatJournalMoney(monthDelta, currency.symbol)} vs {previous.label}
              </p>
            ) : null}
          </div>
        </div>
      </>
    );
  }

  // Tiles show a number once there is one, and an action for as long as there is not.
  const isGuest = !user?.id;
  const showTradeCount = !isGuest && !summaryLoading && closedInWindow > 0;

  return (
    <>
      <div className={fieldClassName}>
        {chrome}
        <div className="mx-auto w-full max-w-2xl px-6 md:max-w-3xl">
          <h1 className={headingClassName}>{headline}</h1>

          <div className="mt-6">{lightBody}</div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-6 pb-8 pt-6 md:max-w-3xl">
        {!isGuest && !summaryLoading ? (
          editingGoal ? (
            <GoalEditor
              initial={goal}
              symbol={currency.symbol}
              onCancel={() => setEditingGoal(false)}
              onSave={saveGoal}
            />
          ) : goal ? (
            <MonthlyGoal
              achieved={current?.netPnl ?? 0}
              goal={goal}
              symbol={currency.symbol}
              onEdit={() => setEditingGoal(true)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingGoal(true)}
              className="flex w-full items-center gap-3 rounded-[1.75rem] bg-ink-surface-foreground/[0.07] px-5 py-4 text-left ring-1 ring-inset ring-ink-surface-foreground/10 transition active:scale-[0.99]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mint text-mint-foreground">
                <Target className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-ink-surface-foreground">
                  Set a monthly goal
                </span>
                <span className="mt-0.5 block text-[13px] text-ink-surface-foreground/60">
                  Track this month against a profit target.
                </span>
              </span>
            </button>
          )
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <MetricCard
            tone="ink"
            label="Position size"
            value={
              <span className="inline-flex items-center gap-1 text-[17px] font-bold text-mint">
                Calculate
                <ArrowUpRight aria-hidden className="h-4 w-4" strokeWidth={2.4} />
              </span>
            }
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
            to={isGuest ? "/welcome" : "/journal"}
          />
        </div>
      </div>
    </>
  );
}
