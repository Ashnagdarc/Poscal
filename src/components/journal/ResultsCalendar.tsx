import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import {
  isSameDay,
  startOfDay,
  toDateKey,
} from "@/lib/historyResults";
import {
  journalCalendarLabel,
  type JournalCalendarDay,
} from "@/lib/journalCalendar";

interface ResultsCalendarProps {
  month: Date;
  onMonthChange: (month: Date) => void;
  selectedDate?: Date;
  onSelectDate: (date: Date | undefined) => void;
  summaries: Map<string, JournalCalendarDay>;
  today: Date;
}

export const ResultsCalendar = ({
  month,
  onMonthChange,
  selectedDate,
  onSelectDate,
  summaries,
  today,
}: ResultsCalendarProps) => {
  const dayModifiers = {
    profitable: (date: Date) => summaries.get(toDateKey(date))?.tone === "win",
    losing: (date: Date) => summaries.get(toDateKey(date))?.tone === "loss",
    breakeven: (date: Date) => summaries.get(toDateKey(date))?.tone === "breakeven",
  };

  return (
    <Calendar
      month={month}
      onMonthChange={onMonthChange}
      selected={selectedDate}
      onSelect={(date) => {
        if (!date) {
          onSelectDate(undefined);
          return;
        }

        if (selectedDate && isSameDay(selectedDate, date)) {
          onSelectDate(undefined);
          return;
        }

        onSelectDate(startOfDay(date));
      }}
      modifiers={dayModifiers}
      className="w-full max-w-full rounded-2xl bg-background p-2 sm:p-3"
      classNames={{
        months: "flex w-full flex-col",
        month: "w-full space-y-2 sm:space-y-3",
        caption: "relative flex items-center justify-center px-8 pb-1 pt-1",
        caption_label: "text-sm font-semibold text-foreground",
        nav: "flex items-center",
        nav_button:
          "inline-flex h-8 w-8 items-center justify-center rounded-full bg-chip p-0 text-chip-foreground transition hover:opacity-80",
        nav_button_previous: "absolute left-0",
        nav_button_next: "absolute right-0",
        table: "w-full border-collapse",
        head_row: "flex w-full",
        head_cell:
          "w-[14.28%] basis-[14.28%] px-0 text-center text-[10px] font-medium text-muted-foreground sm:text-[11px]",
        row: "mt-1 flex w-full sm:mt-2",
        cell: "relative w-[14.28%] basis-[14.28%] p-0.5 sm:p-1",
        day: "h-11 w-full rounded-lg p-0 text-foreground hover:bg-secondary/80 sm:h-14 sm:rounded-xl",
        day_selected:
          "bg-transparent text-foreground ring-2 ring-brand ring-offset-1 ring-offset-background hover:bg-transparent",
        day_today: "bg-transparent text-foreground",
        day_outside: "opacity-25",
      }}
      modifiersClassNames={{
        profitable: "!bg-transparent !text-foreground",
        losing: "!bg-transparent !text-foreground",
        breakeven: "!bg-transparent !text-foreground",
      }}
      components={{
        DayContent: ({
          date,
        }: {
          date: Date;
        }) => {
          const dateKey = toDateKey(date);
          const summary = summaries.get(dateKey);
          const isCurrentMonth = date.getMonth() === month.getMonth();
          const isToday = isSameDay(date, today);

          const toneClass = summary?.tone === "win"
            ? "bg-mint/45 text-ink-surface"
            : summary?.tone === "loss"
              ? "bg-destructive/25 text-foreground"
              : summary?.tone === "breakeven"
                ? "bg-foreground/10 text-foreground"
                : "";

          return (
            <div
              title={summary ? journalCalendarLabel(summary) : undefined}
              className={cn(
                "flex h-full w-full items-center justify-center rounded-lg sm:rounded-xl",
                isCurrentMonth && toneClass,
                isToday && "ring-1 ring-foreground/40",
              )}
            >
              <span className="text-xs font-semibold leading-none sm:text-sm">
                {date.getDate()}
              </span>
            </div>
          );
        },
      }}
    />
  );
};

export const ResultsLegend = () => (
  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-[11px] text-muted-foreground">
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-full bg-mint/45" />
      Profitable
    </span>
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-full bg-destructive/25" />
      Losing
    </span>
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-full bg-foreground/10" />
      Breakeven
    </span>
  </div>
);
