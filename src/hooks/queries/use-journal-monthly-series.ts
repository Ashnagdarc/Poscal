import { useMemo } from "react";
import { useQueries } from "convex/react";
import { anyApi } from "convex/server";

import { useAuth } from "@/contexts/AuthContext";
import { useJournal } from "@/contexts/JournalContext";
import type { JournalCalendarDay } from "@/lib/journalCalendar";

export type JournalMonthPoint = {
  /** `YYYY-MM`, so callers can compare months without parsing labels. */
  key: string;
  label: string;
  netPnl: number;
  closedTrades: number;
};

const MONTHS = 6;

const monthWindows = () => {
  const now = new Date();
  return Array.from({ length: MONTHS }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1 - index), 1);
    const number = date.getMonth() + 1;
    return {
      key: `${date.getFullYear()}-${String(number).padStart(2, "0")}`,
      label: date.toLocaleDateString("en-US", { month: "short" }),
      year: date.getFullYear(),
      month: number,
    };
  });
};

const sumDays = (days: JournalCalendarDay[] | undefined) =>
  (days ?? []).reduce(
    (total, day) => ({
      netPnl: total.netPnl + day.pnl,
      closedTrades: total.closedTrades + day.closedTradeCount,
    }),
    { netPnl: 0, closedTrades: 0 },
  );

/**
 * Net P&L per calendar month for the active journal, oldest first.
 *
 * Six `journalCalendar.getMonth` reads rather than one purpose-built query:
 * `getMonthlySeries` would collapse them into a single round trip, but it does not
 * exist on the deployed backend yet, and the calendar screen already pays this
 * per-month cost. Leading months with no activity are dropped so the bars start at
 * the user's real history instead of showing empty columns.
 */
export const useJournalMonthlySeries = ({
  timeZone = null,
}: {
  timeZone?: string | null;
}) => {
  const { user } = useAuth();
  const { activeJournalId } = useJournal();
  const enabled = Boolean(user?.id && activeJournalId);

  const windows = useMemo(monthWindows, []);

  const requests = useMemo(() => {
    if (!enabled || !activeJournalId) return {};
    return Object.fromEntries(
      windows.map((window) => [
        window.key,
        {
          query: anyApi.journalCalendar.getMonth,
          args: {
            journalId: activeJournalId,
            year: window.year,
            month: window.month,
            timeZone: timeZone ?? null,
          },
        },
      ]),
    );
  }, [activeJournalId, enabled, timeZone, windows]);

  const results = useQueries(requests);

  const months = useMemo<JournalMonthPoint[]>(() => {
    const points = windows.map((window) => {
      const result = results[window.key];
      const days = result instanceof Error ? undefined : result?.days;
      return {
        key: window.key,
        label: window.label,
        ...sumDays(days as JournalCalendarDay[] | undefined),
      };
    });

    const firstActive = points.findIndex(
      (point) => point.netPnl !== 0 || point.closedTrades > 0,
    );
    return firstActive === -1 ? points.slice(-1) : points.slice(firstActive);
  }, [results, windows]);

  const isLoading = enabled && windows.some((window) => results[window.key] === undefined);

  return { months, isLoading };
};
