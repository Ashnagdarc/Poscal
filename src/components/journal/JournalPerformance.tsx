import { useSubscription } from "@/contexts/SubscriptionContext";
import { useProPaywall } from "@/contexts/ProPaywallContext";
import { useMemo, useState } from "react";
import { BarChart3, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowChip } from "@/components/ui/arrow-chip";
import { PillGroup } from "@/components/ui/pill-group";
import { SectionLabel } from "@/components/ui/section-label";
import { ValuePill } from "@/components/ui/value-pill";
import { AreaTrend, type AreaTrendPoint } from "@/components/poscal/area-trend";
import { useCurrency } from "@/contexts/CurrencyContext";
import type { JournalEntry } from "@/lib/calculatorHistory";
import type { JournalTrade } from "@/lib/convexJournal";
import type { JournalTradeStatsSnapshot } from "@/hooks/queries/use-journal-trade-stats";
import type { JournalPerformanceSummary } from "@/hooks/queries/use-journal-trade-facts";
import {
  computeDayOfWeekPerformance,
  computeEquityCurve,
  computeInstrumentBreakdown,
  computeJournalStats,
  computeSessionBreakdown,
  computeStrategyBreakdown,
  formatJournalMoney,
  formatJournalPercent,
  formatJournalR,
  formatProfitFactor,
  toDateKeyInTimeZone,
  type PerformanceBreakdownRow,
} from "@/lib/journalAnalytics";

interface JournalPerformanceProps {
  trades: JournalTrade[];
  calculatorResults?: JournalEntry[];
  isLoading: boolean;
  onAddTrade: () => void;
  startingBalance?: number;
  /** IANA timezone for date labels / day buckets (P-029). */
  timeZone?: string | null;
  /** Complete lifetime scalar stats from the batched server-side snapshot. */
  serverStats?: JournalTradeStatsSnapshot | null;
  isStatsBackfilling?: boolean;
  canLoadMoreTrades?: boolean;
  serverPerformance?: JournalPerformanceSummary | null;
}

const RANGES = [
  { value: "sixMonths", label: "6 mo", days: 180, caption: "Last 6 months" },
  { value: "month", label: "Month", days: 30, caption: "Last 30 days" },
  { value: "week", label: "Week", days: 7, caption: "Last 7 days" },
  { value: "day", label: "Day", days: 1, caption: "Today" },
] as const;

type RangeValue = (typeof RANGES)[number]["value"];

const shortDate = (dateKey: string, timeZone?: string | null) => {
  const date = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(date.getTime())) return dateKey;
  try {
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(timeZone ? { timeZone } : {}),
    });
  } catch {
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
};

/** Equity levels are balances, so they read without a P&L sign. */
const formatBalance = (value: number, symbol: string) =>
  Number.isFinite(value)
    ? `${value < 0 ? "-" : ""}${symbol}${Math.abs(value).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    : "—";

const StatRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-center justify-between gap-3 py-4">
    <div>
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-[26px] font-bold leading-none tracking-[-0.02em] tabular-nums text-foreground">
        {value}
      </p>
    </div>
    <ArrowChip />
  </div>
);

const MetricCard = ({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "positive" | "negative";
}) => {
  const toneClass =
    tone === "positive"
      ? "text-emerald-500 dark:text-emerald-400"
      : tone === "negative"
        ? "text-red-500 dark:text-red-400"
        : "text-foreground";

  return (
    <div className="rounded-[1.75rem] bg-card px-5 py-5 shadow-soft">
      <p className="text-[13px] font-medium leading-none text-muted-foreground">{label}</p>
      <p className={`mt-2 font-display text-[28px] font-bold leading-none tracking-[-0.02em] tabular-nums ${toneClass}`}>
        {value}
      </p>
      {hint ? <p className="mt-2 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
};

const EmptyState = ({ onAddTrade }: { onAddTrade: () => void }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl bg-secondary px-6 py-12 text-center">
    <BarChart3 className="mb-3 h-12 w-12 opacity-30" />
    <p className="font-semibold text-foreground">No trades logged yet</p>
    <p className="mt-1 max-w-sm text-sm text-muted-foreground">
      Log trades to unlock performance insights and charts.
    </p>
    <Button className="mt-4" onClick={onAddTrade}>
      <Plus className="mr-2 h-4 w-4" />
      Log Trade
    </Button>
  </div>
);

const BreakdownSection = ({
  title,
  subtitle,
  rows,
  currencySymbol,
  emptyHint,
}: {
  title: string;
  subtitle: string;
  rows: PerformanceBreakdownRow[];
  currencySymbol: string;
  emptyHint: string;
}) => {
  const activeRows = rows.filter((row) => row.trades > 0);

  return (
    <section className="rounded-2xl bg-secondary p-3 sm:p-4">
      <div className="mb-3">
        <h3 className="text-base font-bold text-foreground">{title}</h3>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <div className="space-y-2">
        {activeRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{emptyHint}</p>
        ) : (
          activeRows.map((row) => (
            <div key={row.key} className="rounded-2xl bg-background p-3">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="truncate text-sm font-semibold text-foreground">{row.label}</p>
                <p
                  className={`shrink-0 text-sm font-bold ${
                    row.pnl >= 0 ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {formatJournalMoney(row.pnl, currencySymbol)}
                </p>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-brand transition-all"
                  style={{ width: `${row.winRate}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {row.wins}W / {row.losses}L · {row.trades} trade{row.trades === 1 ? "" : "s"}
                </span>
                <span>{formatJournalPercent(row.winRate)}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
};

export const JournalPerformance = ({
  trades,
  calculatorResults: _calculatorResults = [],
  isLoading,
  onAddTrade,
  startingBalance = 0,
  timeZone = null,
  serverStats = null,
  isStatsBackfilling = false,
  canLoadMoreTrades = false,
  serverPerformance = null,
}: JournalPerformanceProps) => {
  const { hasPro } = useSubscription();
  const openPro = useProPaywall();
  void _calculatorResults;
  const { currency } = useCurrency();

  const localStats = useMemo(
    // Manual Trades analytics must not blend calculator history (DAN-011 / P-024).
    () => computeJournalStats(trades, [], startingBalance),
    [trades, startingBalance],
  );

  const stats = useMemo(() => {
    if (!serverStats) return localStats;

    const avgWin = serverStats.wins > 0 ? serverStats.winPnlSum / serverStats.wins : null;
    const avgLoss = serverStats.losses > 0 ? serverStats.lossAbsSum / serverStats.losses : null;
    let profitFactor: number | null = null;
    if (serverStats.closedWithPnl > 0) {
      profitFactor = serverStats.grossLoss > 0
        ? serverStats.grossProfit / serverStats.grossLoss
        : serverStats.grossProfit > 0
          ? Number.POSITIVE_INFINITY
          : null;
    }

    return {
      totalTrades: serverStats.totalTrades,
      closedTrades: serverStats.closedTrades,
      openTrades: serverStats.openTrades,
      wins: serverStats.wins,
      losses: serverStats.losses,
      breakeven: serverStats.breakeven,
      winRate: serverStats.closedWithPnl > 0
        ? (serverStats.wins / serverStats.closedWithPnl) * 100
        : 0,
      totalPnl: serverStats.totalPnl,
      grossProfit: serverStats.grossProfit,
      grossLoss: serverStats.grossLoss,
      profitFactor,
      avgWin,
      avgLoss,
      avgWinLossRatio: avgWin !== null && avgLoss !== null && avgLoss > 0 ? avgWin / avgLoss : null,
      bestTrade: serverStats.bestTrade,
      worstTrade: serverStats.worstTrade,
      avgR: serverStats.rCount > 0 ? serverStats.rSum / serverStats.rCount : null,
      expectancy: serverStats.closedWithPnl > 0
        ? serverStats.totalPnl / serverStats.closedWithPnl
        : null,
      maxDrawdown: serverStats.maxDrawdown,
      maxConsecutiveWins: serverStats.maxConsecutiveWins,
      maxConsecutiveLosses: serverStats.maxConsecutiveLosses,
    };
  }, [localStats, serverStats]);
  const localDayPerformance = useMemo(
    () => computeDayOfWeekPerformance(trades, timeZone),
    [trades, timeZone],
  );
  const localStrategyBreakdown = useMemo(() => computeStrategyBreakdown(trades), [trades]);
  const localSessionBreakdown = useMemo(() => computeSessionBreakdown(trades), [trades]);
  const localInstrumentBreakdown = useMemo(() => computeInstrumentBreakdown(trades), [trades]);

  const dayPerformance = serverPerformance?.dayPerformance ?? localDayPerformance;
  const strategyBreakdown = (serverPerformance?.strategyBreakdown ?? localStrategyBreakdown) as PerformanceBreakdownRow[];
  const sessionBreakdown = (serverPerformance?.sessionBreakdown ?? localSessionBreakdown) as PerformanceBreakdownRow[];
  const instrumentBreakdown = (serverPerformance?.instrumentBreakdown ?? localInstrumentBreakdown) as PerformanceBreakdownRow[];
  const closedManualWithPnl = useMemo(
    () =>
      trades.filter(
        (trade) =>
          trade.status === "closed" &&
          trade.pnl !== null &&
          trade.pnl !== undefined &&
          Number.isFinite(trade.pnl),
      ).length,
    [trades],
  );

  const pnlTone = stats.totalPnl > 0 ? "positive" : stats.totalPnl < 0 ? "negative" : "neutral";

  const [range, setRange] = useState<RangeValue>("month");
  const activeRange = RANGES.find((option) => option.value === range) ?? RANGES[1];

  const equityPoints = useMemo(
    () => serverPerformance?.equityCurve ?? computeEquityCurve(trades, [], startingBalance, timeZone),
    [serverPerformance, trades, startingBalance, timeZone],
  );

  // The server samples the curve above 500 closed trades, so per-range counts
  // are only exact while every trade still has its own point.
  const isSampled = serverPerformance?.factCount != null
    && equityPoints.length - 1 < serverPerformance.factCount;

  const windowed = useMemo(() => {
    const fromKey = toDateKeyInTimeZone(
      new Date(Date.now() - activeRange.days * 86_400_000),
      timeZone,
    );
    const traded = equityPoints.filter((point) => point.dateKey !== "");
    const before = traded.filter((point) => point.dateKey < fromKey);
    const inside = traded.filter((point) => point.dateKey >= fromKey);
    const startValue = before.length
      ? before[before.length - 1].value
      : (equityPoints[0]?.value ?? startingBalance);

    return {
      startValue,
      endValue: inside.length ? inside[inside.length - 1].value : startValue,
      points: inside,
    };
  }, [equityPoints, activeRange.days, timeZone, startingBalance]);

  const startValue = isSampled ? startingBalance : windowed.startValue;
  const endValue = isSampled ? startingBalance + stats.totalPnl : windowed.endValue;
  const netProfit = endValue - startValue;
  const closedInRange = isSampled ? stats.closedTrades : windowed.points.length;
  const averagePerTrade = closedInRange > 0 ? netProfit / closedInRange : null;
  const hasTradesInRange = isSampled || windowed.points.length > 0;

  const series = useMemo<AreaTrendPoint[]>(
    () => [
      { label: "Start", value: startValue },
      ...windowed.points.map((point) => ({ label: point.dateKey, value: point.value })),
      { label: "Now", value: endValue },
    ],
    [startValue, endValue, windowed.points],
  );

  const axisTicks = useMemo(() => {
    const picks = [0.25, 0.5, 0.75].map((fraction) =>
      Math.round(fraction * (windowed.points.length - 1)),
    );
    return Array.from(new Set(picks))
      .filter((index) => index >= 0 && index < windowed.points.length)
      .map((index) => shortDate(windowed.points[index].dateKey, timeZone));
  }, [windowed.points, timeZone]);

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-11 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    );
  }

  if (!serverStats && canLoadMoreTrades) {
    return (
      <div
        role="status"
        className="rounded-2xl bg-secondary px-4 py-8 text-center text-sm text-muted-foreground"
      >
        Preparing complete lifetime statistics…
      </div>
    );
  }

  if (!hasPro) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <MetricCard
            label="Net P&L"
            value={formatJournalMoney(stats.totalPnl, currency.symbol)}
            tone={pnlTone}
          />
          <MetricCard label="Win Rate" value={formatJournalPercent(stats.winRate)} />
          <MetricCard label="Trades" value={String(stats.totalTrades)} />
        </div>
        <button
          type="button"
          className="w-full rounded-2xl border border-border bg-muted/40 p-5 text-left"
          onClick={() => openPro("Unlock full analytics")}
        >
          <h3 className="font-semibold">Full analytics · Poscal Pro</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Unlock drawdown, expectancy, strategy and session breakdowns, and equity charts.
          </p>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {serverPerformance?.truncated ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          Detailed performance views are capped at 20,000 closed trades. Lifetime headline totals remain complete.
        </div>
      ) : null}

      {stats.totalTrades === 0 ? (
        <EmptyState onAddTrade={onAddTrade} />
      ) : (
        <>
          <PillGroup<RangeValue>
            options={RANGES}
            value={range}
            onChange={setRange}
            ariaLabel="Chart range"
            stretch
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <ValuePill label="Start" value={formatBalance(startValue, currency.symbol)} />
            <ValuePill
              label="Now"
              value={formatBalance(endValue, currency.symbol)}
              variant="ink"
            />
          </div>

          {hasTradesInRange ? (
            <section>
              <AreaTrend
                data={series}
                baseline={startValue}
                height={200}
                formatValue={(value) => formatBalance(value, currency.symbol)}
              />
              <div className="mt-1 flex items-center justify-between px-1 text-[11px] text-muted-foreground">
                <span>Start</span>
                {axisTicks.map((tick) => (
                  <span key={tick}>{tick}</span>
                ))}
                <span>Now</span>
              </div>
            </section>
          ) : (
            <div className="rounded-2xl bg-secondary px-4 py-8 text-center">
              <p className="text-sm font-semibold text-foreground">
                No closed trades in this range
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {activeRange.caption} · balance held at {formatBalance(endValue, currency.symbol)}
              </p>
            </div>
          )}

          <div className="divide-y divide-border/60">
            <StatRow label="Net profit" value={formatJournalMoney(netProfit, currency.symbol)} />
            <StatRow
              label="Average per trade"
              value={formatJournalMoney(averagePerTrade, currency.symbol)}
            />
            <StatRow label="Closed trades" value={String(closedInRange)} />
          </div>

          <p className="px-1 text-[11px] text-muted-foreground">
            Lifetime: {serverStats ? serverStats.closedWithPnl : closedManualWithPnl} closed with P&amp;L
            {stats.openTrades > 0 ? ` · ${stats.openTrades} open` : ""}
            {stats.totalTrades !== (serverStats ? serverStats.closedWithPnl : closedManualWithPnl)
              ? ` · ${stats.totalTrades} total`
              : ""}
            {isStatsBackfilling ? " · updating" : ""}
          </p>

          <section className="rounded-2xl bg-secondary p-3 sm:p-4">
            <SectionLabel className="mb-3">Edge</SectionLabel>
            <div className="grid grid-cols-2 gap-3">
              <MetricCard
                label="Expectancy"
                value={formatJournalMoney(stats.expectancy, currency.symbol)}
                hint="Avg P&L per closed trade"
              />
              <MetricCard
                label="Avg R"
                value={formatJournalR(stats.avgR)}
                hint={stats.avgR === null ? "Needs risk amount on trades" : "Mean R multiple"}
              />
              <MetricCard
                label="Avg Win"
                value={formatJournalMoney(stats.avgWin, currency.symbol)}
                tone="positive"
              />
              <MetricCard
                label="Avg Loss"
                value={formatJournalMoney(stats.avgLoss ? -stats.avgLoss : null, currency.symbol)}
                tone="negative"
              />
            </div>
          </section>

          <section className="rounded-2xl bg-secondary p-3 sm:p-4">
            <SectionLabel className="mb-3">Risk &amp; extremes</SectionLabel>
            <div className="grid grid-cols-2 gap-3">
              <MetricCard
                label="Max Drawdown"
                value={formatJournalMoney(stats.maxDrawdown, currency.symbol)}
                hint={startingBalance > 0 ? "Peak-to-trough from start" : "From trade P&L only"}
                tone={stats.maxDrawdown != null && stats.maxDrawdown < 0 ? "negative" : "neutral"}
              />
              <MetricCard
                label="Profit Factor"
                value={formatProfitFactor(stats.profitFactor)}
                hint={
                  stats.profitFactor === Number.POSITIVE_INFINITY
                    ? "No losing trades"
                    : undefined
                }
              />
              <MetricCard
                label="Best Streak"
                value={stats.maxConsecutiveWins ? `${stats.maxConsecutiveWins}W` : "—"}
                tone="positive"
              />
              <MetricCard
                label="Worst Streak"
                value={stats.maxConsecutiveLosses ? `${stats.maxConsecutiveLosses}L` : "—"}
                tone="negative"
              />
              <MetricCard
                label="Best Trade"
                value={formatJournalMoney(stats.bestTrade, currency.symbol)}
                tone="positive"
              />
              <MetricCard
                label="Worst Trade"
                value={formatJournalMoney(stats.worstTrade, currency.symbol)}
                tone="negative"
              />
            </div>
          </section>

          {serverPerformance ? (
            <>
              <BreakdownSection
                title="By Strategy"
                subtitle="From Tags / Setup on closed trades"
                rows={strategyBreakdown}
                currencySymbol={currency.symbol}
                emptyHint="Add Tags / Setup on closed trades to see strategy rollups."
              />
              <BreakdownSection
                title="By Session"
                subtitle="UTC session windows (Asian · London · NY)"
                rows={sessionBreakdown}
                currencySymbol={currency.symbol}
                emptyHint="Close trades with dates to see session performance."
              />
              <BreakdownSection
                title="By Instrument"
                subtitle="Pair / symbol breakdown"
                rows={instrumentBreakdown}
                currencySymbol={currency.symbol}
                emptyHint="Close trades with P&L to see instrument performance."
              />

              <section className="rounded-2xl bg-secondary p-3 sm:p-4">
                <SectionLabel className="mb-3">Win rate by weekday</SectionLabel>
                <div className="space-y-2">
                  {dayPerformance.map((day) => (
                    <div key={day.day} className="rounded-2xl bg-background p-3">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p className="text-sm font-semibold text-foreground">{day.day}</p>
                        <p className="text-sm font-bold text-foreground">
                          {day.total ? formatJournalPercent(day.winRate) : "—"}
                        </p>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${day.total ? day.winRate : 0}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                        <span>{day.wins}W / {day.losses}L</span>
                        <span>{formatJournalMoney(day.pnl, currency.symbol)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <div
              role="status"
              className="rounded-2xl bg-secondary px-4 py-8 text-center text-sm text-muted-foreground"
            >
              Preparing complete performance history…
            </div>
          )}
        </>
      )}
    </div>
  );
};


