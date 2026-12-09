import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { refreshCalendar, feedRef } = vi.hoisted(() => ({
  refreshCalendar: vi.fn(),
  feedRef: { current: [] as Record<string, unknown>[] },
}));

vi.mock("convex/react", async () => {
  const { api } = await import("../../convex/_generated/api");
  return {
    useQuery: (fn: unknown) =>
      fn === (api as any).news.getIngestState
        ? { lastIngestAtMs: Date.now(), lastNewsCount: 1, hasError: false }
        : feedRef.current,
    useAction: () => refreshCalendar,
  };
});

import News from "./News";
import { CalendarHeroCard, type CalendarHeroEvent } from "@/components/calendar/CalendarHeroCard";
import { CurrencyProvider } from "@/contexts/CurrencyContext";

const NOW = Date.parse("2026-10-03T15:00:00");
const MINUTE = 60_000;

type FeedEvent = {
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

const openWith = async (event: Partial<FeedEvent> = {}) => {
  feedRef.current = [
    {
      id: "usd-1",
      country: "USD",
      event: "Existing Home Sales",
      impact: "low",
      scheduledAtMs: NOW + 50 * MINUTE,
      actual: null,
      estimate: "3.65B",
      previous: "3.75M",
      unit: null,
      detailUrl: "https://www.forexfactory.com/calendar/detail/1122334",
      ...event,
    },
  ];

  await act(async () => {
    render(
      <CurrencyProvider>
        <News />
      </CurrencyProvider>,
    );
  });
};

const card = () => screen.getByRole("article");

describe("calendar hero card", () => {
  beforeEach(() => {
    refreshCalendar.mockReset();
    refreshCalendar.mockResolvedValue({ ok: true, skipped: true });
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads the countdown forwards", async () => {
    await openWith();

    expect(screen.getByText("50m")).toBeTruthy();
    expect(screen.getByText(/^until /).textContent).toMatch(/^until \d{2}:\d{2}$/);
    expect(screen.queryByText(/in$/i)).toBeNull();
  });

  it("says which market once, in its own code", async () => {
    await openWith();

    expect(card().textContent).toContain("USD");
    expect(card().textContent).not.toContain("US dollar");
  });

  it("gives one clock instead of a local and an ET copy of the same minute", async () => {
    await openWith();

    expect(card().textContent).not.toMatch(/ET\b/);
    expect(card().textContent).not.toMatch(/local/);
  });

  it("drops the essay and the outbound link from the countdown", async () => {
    await openWith();

    expect(card().textContent).not.toContain("Usually a smaller move");
    expect(screen.queryByRole("link", { name: /Forex Factory/ })).toBeNull();
  });

  it("holds back an actual that has not printed yet", async () => {
    await openWith();

    expect(card().textContent).not.toContain("Actual");
    expect(card().textContent).not.toContain("—");
    expect(screen.getByText("3.65B")).toBeTruthy();
    expect(screen.getByText("3.75M")).toBeTruthy();
  });

  it("promotes the print to the headline once it is out", async () => {
    await openWith({ impact: "high", scheduledAtMs: NOW - 45 * MINUTE, actual: "3.62B" });

    expect(screen.getByText("3.62B")).toBeTruthy();
    expect(screen.getByText(/^printed \d{2}:\d{2}$/)).toBeTruthy();
    expect(screen.getByText("Below forecast")).toBeTruthy();
  });

  it("admits a release that never printed a figure", async () => {
    await openWith({ scheduledAtMs: NOW - 45 * MINUTE });

    expect(screen.getByText(/^no figure · \d{2}:\d{2}$/)).toBeTruthy();
    expect(screen.queryByText("Below forecast")).toBeNull();
  });
});

describe("hero clock", () => {
  const renderCard = (event: CalendarHeroEvent) =>
    render(<CalendarHeroCard event={event} nowMs={NOW} />);

  it("gives today's release only the minute", () => {
    renderCard({
      country: "USD",
      event: "Existing Home Sales",
      impact: "low",
      scheduledAtMs: NOW + 50 * MINUTE,
      actual: null,
      estimate: "3.65B",
      previous: "3.75M",
      unit: null,
    });

    expect(screen.getByText(/^until \d{2}:\d{2}$/)).toBeTruthy();
  });

  it("adds the weekday once the print is a day away", () => {
    renderCard({
      country: "USD",
      event: "Nonfarm Payrolls",
      impact: "high",
      scheduledAtMs: NOW + 26 * 60 * MINUTE,
      actual: null,
      estimate: "180K",
      previous: "142K",
      unit: null,
    });

    expect(screen.getByText(/^until [A-Z][a-z]{2} \d{2}:\d{2}$/)).toBeTruthy();
  });
});
