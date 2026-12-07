import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ResultsCalendar, ResultsLegend } from "./ResultsCalendar";
import { toDateKey } from "@/lib/historyResults";
import type { JournalCalendarDay } from "@/lib/journalCalendar";

const month = new Date(2026, 11, 1);
const today = new Date(2026, 11, 7);

const day = (tone: JournalCalendarDay["tone"]): JournalCalendarDay => ({
  tone,
  tradeCount: 1,
} as JournalCalendarDay);

const summaries = new Map<string, JournalCalendarDay>([
  [toDateKey(new Date(2026, 11, 3)), day("win")],
  [toDateKey(new Date(2026, 11, 4)), day("loss")],
  [toDateKey(new Date(2026, 11, 5)), day("breakeven")],
]);

const renderCalendar = () =>
  render(
    <ResultsCalendar
      month={month}
      onMonthChange={() => {}}
      selectedDate={undefined}
      onSelectDate={() => {}}
      summaries={summaries}
      today={today}
    />,
  );

const cellFor = (label: string) => {
  const span = screen.getByText(label, { selector: "span" });
  return span.parentElement as HTMLElement;
};

describe("ResultsCalendar", () => {
  it("marks profitable, losing and breakeven days", () => {
    renderCalendar();
    expect(cellFor("3").className).toContain("bg-mint/45");
    expect(cellFor("4").className).toContain("bg-destructive/25");
    expect(cellFor("5").className).toContain("bg-foreground/10");
  });

  it("rings today and leaves days without results plain", () => {
    renderCalendar();
    expect(cellFor("7").className).toContain("ring-1");
    expect(cellFor("10").className).not.toContain("bg-mint/45");
  });

  it("keeps the legend to a single row of labels", () => {
    render(<ResultsLegend />);
    expect(screen.getByText("Profitable")).toBeInTheDocument();
    expect(screen.getByText("Losing")).toBeInTheDocument();
    expect(screen.getByText("Breakeven")).toBeInTheDocument();
    expect(screen.queryByText("No results")).not.toBeInTheDocument();
  });
});
