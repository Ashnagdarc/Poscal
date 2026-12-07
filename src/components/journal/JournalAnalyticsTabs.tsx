import { useSubscription } from "@/contexts/SubscriptionContext";
import { useProPaywall } from "@/contexts/ProPaywallContext";
import { useMemo } from "react";
import { BarChart3, Plus } from "lucide-react";
import {
  EChartsAreaChart,
  type ChartConfig,
} from "@/components/evilcharts/charts/echarts-area-chart";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionLabel } from "@/components/ui/section-label";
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
  type PerformanceBreakdownRow,
} from "@/lib/journalAnalytics";
import { cn } from "@/lib/utils";

interface JournalAnalyticsTabsProps {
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

const equityChartConfig = {
  equity: {
    label: "Equity",
    colors: {
      light: ["#047857", "#0ea5e9", "#8b5cf6"],
      dark: ["#34d399", "#38bdf8", "#a78bfa"],
    },
  },
} satisfies ChartConfig;

const CumulativePnlAreaChart = ({
  trades,
  calculatorResults = [],
  currencySymbol,
  startingBalance = 0,
  timeZone = null,
  equityPointsOverride = null,
}: {
  trades: JournalTrade[];
  calculatorResults?: JournalEntry[];
  currencySymbol: string;
  startingBalance?: number;
  timeZone?: string | null;
  equityPointsOverride?: Array<{
    label: string;
    value: number;
    tradePnl: number;
    pair: string | null;
    dateKey: string;
  }> | null;
}) => {
  const localEquityPoints = useMemo(
    () => computeEquityCurve(trades, calculatorResults, startingBalance, timeZone),
    [trades, calculatorResults, startingBalance, timeZone],
  );
  const equityPoints = equityPointsOverride ?? localEquityPoints;

  const chartData = useMemo(
    () =>
      equityPoints.map((point, index) => ({
        date: index === 0 ? "Start" : point.label,
        equity: Number(point.value.toFixed(2)),
      })),
    [equityPoints],
  );

  const lastValue = equityPoints[equityPoints.length - 1]?.value ?? startingBalance;
  const closedCount = Math.max(equityPoints.length - 1, 0);
  const isPositive = lastValue >= startingBalance;
  const firstLabel = chartData[1]?.date;
  const lastLabel = chartData[chartData.length - 1]?.date;

  if (chartData.length < 2) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Add more closed trades to see the equity curve
      </p>
    );
  }

  return (
    <div className="flex w-full flex-col">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-base font-medium tracking-tight text-foreground sm:text-lg">
            Cumulative P&amp;L
          </span>
          <span className="max-w-[28ch] text-xs leading-snug text-muted-foreground">
            Equity curve from {closedCount} closed trade{closedCount === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span
            className={cn(
              "text-2xl font-semibold tracking-tight sm:text-4xl",
              isPositive ? "text-emerald-400" : "text-red-400",
            )}
          >
            {formatJournalMoney(lastValue, currencySymbol)}
          </span>
          <span className="text-xs text-muted-foreground">
            {firstLabel && lastLabel ? `${firstLabel} – ${lastLabel}` : "Net growth"}
          </span>
        </div>
      </div>

      <div className="relative mt-2 h-56 w-full sm:h-64">
        <EChartsAreaChart
          data={chartData}
          config={equityChartConfig}
          xDataKey="date"
          className="h-full w-full"
          curveType="monotone"
          enableHoverReveal
          chartOptions={{
            grid: { left: 0, right: 0, top: 16, bottom: 0, outerBoundsMode: "none" },
            yAxis: { type: "value", show: false, scale: true, boundaryGap: ["16%", "20%"] },
          }}
        >
          <EChartsAreaChart.Tooltip variant="frosted-glass" />
          <EChartsAreaChart.Area
            dataKey="equity"
            variant="gradient"
            strokeVariant="solid"
            strokeWidth={2.5}
          >
            <EChartsAreaChart.ActiveDot variant="ping" />
          </EChartsAreaChart.Area>
        </EChartsAreaChart>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-between px-1 pb-1 text-[10px] text-muted-foreground sm:px-2 sm:text-xs">
          <span>{chartData[1]?.date}</span>
          <span>{chartData[chartData.length - 1]?.date}</span>
        </div>
      </div>
    </div>
  );
};

export const JournalAnalyticsTabs = ({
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
}: JournalAnalyticsTabsProps) => {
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
      <p className="text-sm text-muted-foreground">
        {serverStats ? serverStats.closedWithPnl : closedManualWithPnl} closed with P&amp;L
        {stats.openTrades > 0 ? ` · ${stats.openTrades} open` : ""}
        {stats.totalTrades !== (serverStats ? serverStats.closedWithPnl : closedManualWithPnl)
          ? ` · ${stats.totalTrades} total`
          : ""}
        {isStatsBackfilling ? " · updating lifetime stats" : ""}
      </p>

      {serverPerformance?.truncated ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          Detailed performance views are capped at 20,000 closed trades. Lifetime headline totals remain complete.
        </div>
      ) : null}

      {stats.totalTrades === 0 ? (
        <EmptyState onAddTrade={onAddTrade} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <MetricCard
                label="Net P&L"
                value={formatJournalMoney(stats.totalPnl, currency.symbol)}
                tone={pnlTone}
              />
            </div>
            <MetricCard
              label="Win Rate"
              value={formatJournalPercent(stats.winRate)}
              hint={`${stats.wins}W / ${stats.losses}L`}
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
          </div>

          <section className="overflow-hidden rounded-2xl bg-secondary p-3 sm:p-4">
            <CumulativePnlAreaChart
              trades={trades}
              calculatorResults={[]}
              currencySymbol={currency.symbol}
              startingBalance={startingBalance}
              timeZone={timeZone}
              equityPointsOverride={serverPerformance?.equityCurve ?? null}
            />
          </section>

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
                label="Streaks"
                value={`${stats.maxConsecutiveWins}W / ${stats.maxConsecutiveLosses}L`}
                hint="Longest win and loss runs"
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


