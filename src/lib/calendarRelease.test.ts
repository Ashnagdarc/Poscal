import { describe, expect, it } from "vitest";
import {
  dayKind,
  defaultCurrencyFilter,
  impactSummary,
  nextUpEvent,
  parseCalendarNumber,
  releaseVerdict,
  shortRelative,
  timeBlocks,
  visibleCurrencies,
} from "./calendarRelease";

const HOUR = 60 * 60 * 1000;

describe("calendar release timing", () => {
  const now = Date.parse("2026-10-03T15:00:00");

  it("classifies the selected day against today", () => {
    expect(dayKind(now, now)).toBe("today");
    expect(dayKind(now - 24 * HOUR, now)).toBe("past");
    expect(dayKind(now + 24 * HOUR, now)).toBe("future");
  });

  it("formats a short countdown", () => {
    expect(shortRelative(now + 90 * 60_000, now)).toBe("In 1h 30m");
    expect(shortRelative(now - 12 * 60_000, now)).toBe("12m ago");
  });

  it("compares a print with the forecast", () => {
    expect(parseCalendarNumber("180K")).toBe(180_000);
    expect(releaseVerdict("3.8%", "3.6%")).toBe("Above forecast");
    expect(releaseVerdict("1.5%", "1.5%")).toBe("In line with forecast");
    expect(releaseVerdict("180K", "3.6%")).toBeNull();
  });

  it("explains impact in plain language", () => {
    expect(impactSummary("high")).toMatch(/High impact/);
    expect(impactSummary("holiday")).toMatch(/Holiday/);
  });
});

describe("calendar glance view", () => {
  const now = Date.parse("2026-10-03T15:00:00");
  const at = (hours: number, minutes = 0, seconds = 0) =>
    now + hours * 60 * 60_000 + minutes * 60_000 + seconds * 1000;

  it("groups releases that share a clock time into one block", () => {
    const blocks = timeBlocks([
      { scheduledAtMs: at(5, 30), impact: "high" },
      { scheduledAtMs: at(5), impact: "medium" },
      { scheduledAtMs: at(5, 0, 20), impact: "high" },
      { scheduledAtMs: at(-5, 30), impact: "low" },
    ]);

    expect(blocks.map((block) => block.events.length)).toEqual([1, 2, 1]);
    expect(blocks[1].atMs).toBe(at(5));
    expect(blocks[1].tone).toBe("high");
  });

  it("ranks a block by its loudest release, with holidays last", () => {
    const mixed = timeBlocks([
      { scheduledAtMs: at(5), impact: "holiday" },
      { scheduledAtMs: at(5, 0, 20), impact: "low" },
    ]);
    expect(mixed[0].tone).toBe("low");
  });

  it("features the soonest release in the chosen currency", () => {
    const rows = [
      { id: "usd", country: "USD", scheduledAtMs: at(0.5), impact: "high" },
      { id: "eur", country: "EUR", scheduledAtMs: at(0.17), impact: "medium" },
    ];

    expect(nextUpEvent(rows, now, null)?.id).toBe("eur");
    expect(nextUpEvent(rows, now, "USD")?.id).toBe("usd");
  });

  it("falls back to the newest print that actually has a figure", () => {
    const rows = [
      { id: "blank", country: "USD", scheduledAtMs: at(-1), impact: "high", actual: null },
      { id: "printed", country: "USD", scheduledAtMs: at(-2), impact: "high", actual: "3.8%" },
    ];

    expect(nextUpEvent(rows, now, "USD")?.id).toBe("printed");
    expect(nextUpEvent([rows[0]], now, "USD")?.id).toBe("blank");
  });

  it("orders currencies by how much they can move the market", () => {
    const summary = visibleCurrencies([
      { country: "USD", impact: "high" },
      { country: "USD", impact: "low" },
      { country: "EUR", impact: "high" },
      { country: "EUR", impact: "high" },
      { country: "GBP", impact: "holiday" },
    ]);

    expect(summary.map((row) => row.country)).toEqual(["EUR", "USD", "GBP"]);
    expect(summary[0]).toMatchObject({ highCount: 2, count: 2, label: "Euro" });
  });

  it("defaults the currency filter to the account currency when it is trading", () => {
    const summary = visibleCurrencies([
      { country: "USD", impact: "high" },
      { country: "EUR", impact: "high" },
    ]);

    expect(defaultCurrencyFilter(summary, "usd")).toBe("USD");
    expect(defaultCurrencyFilter(summary, "CHF")).toBeNull();
    expect(defaultCurrencyFilter(summary, null)).toBeNull();
  });
});
