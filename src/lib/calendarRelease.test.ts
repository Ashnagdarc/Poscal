import { describe, expect, it } from "vitest";
import {
  dayKind,
  defaultCurrencyFilter,
  formatFigure,
  heroFigures,
  heroHeadline,
  impactSummary,
  nextUpEvent,
  parseCalendarNumber,
  relativeAmount,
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

  it("attaches the feed unit only once to each figure", () => {
    expect(formatFigure("3.65", "M")).toBe("3.65M");
    expect(formatFigure("3.65", null)).toBe("3.65");
    expect(formatFigure(null, "M")).toBe("—");
  });
});

describe("calendar hero card", () => {
  const now = Date.parse("2026-10-03T15:00:00");
  const at = (minutes: number) => now + minutes * 60_000;

  it("gives a bare duration so the card can name the direction itself", () => {
    expect(relativeAmount(20_000)).toBe("now");
    expect(relativeAmount(50 * 60_000)).toBe("50m");
    expect(relativeAmount(-50 * 60_000)).toBe("50m");
    expect(relativeAmount(90 * 60_000)).toBe("1h 30m");
    expect(relativeAmount(26 * 60 * 60_000)).toBe("1d");
  });

  it("counts down to the clock before a print", () => {
    expect(heroHeadline({ scheduledAtMs: at(50), actual: null }, now, "15:50")).toEqual({
      value: "50m",
      label: "until 15:50",
    });
  });

  it("names a release that is on the minute as printing", () => {
    expect(heroHeadline({ scheduledAtMs: at(0.4), actual: null }, now, "15:00")).toEqual({
      value: "now",
      label: "printing",
    });
  });

  it("leads with the printed figure once it is out", () => {
    expect(heroHeadline({ scheduledAtMs: at(-45), actual: "3.62M" }, now, "14:15")).toEqual({
      value: "3.62M",
      label: "printed 14:15",
    });
  });

  it("admits a print never arrived instead of showing a dash as news", () => {
    expect(heroHeadline({ scheduledAtMs: at(-45), actual: null }, now, "14:15")).toEqual({
      value: "—",
      label: "no figure · 14:15",
    });
  });

  it("keeps only the reference figures the hero has not already shown", () => {
    expect(heroFigures({ estimate: "3.65M", previous: "3.75M", unit: null })).toEqual([
      { label: "Forecast", value: "3.65M" },
      { label: "Previous", value: "3.75M" },
    ]);
    expect(heroFigures({ estimate: null, previous: "180K", unit: null })).toEqual([
      { label: "Previous", value: "180K" },
    ]);
    expect(heroFigures({ estimate: "", previous: null, unit: null })).toEqual([]);
    expect(heroFigures({ estimate: "3.65", previous: "3.75", unit: "M" })).toEqual([
      { label: "Forecast", value: "3.65M" },
      { label: "Previous", value: "3.75M" },
    ]);
  });
});
