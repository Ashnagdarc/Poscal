import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { refreshCalendar } = vi.hoisted(() => ({ refreshCalendar: vi.fn() }));

vi.mock("convex/react", async () => {
  const { api } = await import("../../convex/_generated/api");
  return {
    useQuery: (fn: unknown) =>
      fn === (api as any).news.getIngestState
        ? {
            lastIngestAtMs: Date.now(),
            lastNewsCount: 12,
            hasError: false,
            updatedAtMs: Date.now(),
          }
        : [],
    useAction: () => refreshCalendar,
  };
});

import News from "./News";
import { CurrencyProvider } from "@/contexts/CurrencyContext";

const MINUTE = 60_000;

const open = async () => {
  await act(async () => {
    render(
      <CurrencyProvider>
        <News />
      </CurrencyProvider>,
    );
  });
};

describe("calendar ingest policy", () => {
  beforeEach(() => {
    refreshCalendar.mockReset();
    refreshCalendar.mockResolvedValue({ ok: true, skipped: true });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("pulls the feed once when the page opens", async () => {
    await open();

    expect(refreshCalendar).toHaveBeenCalledTimes(1);
    expect(refreshCalendar).toHaveBeenCalledWith({ force: false });
  });

  it("stops driving ingest while the page stays open", async () => {
    await open();

    await act(async () => {
      vi.advanceTimersByTime(30 * MINUTE);
    });
    expect(refreshCalendar).toHaveBeenCalledTimes(1);

    await act(async () => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refreshCalendar).toHaveBeenCalledTimes(1);
  });

  it("still refreshes when the reader asks for it", async () => {
    await open();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh calendar" }));
    });

    expect(refreshCalendar).toHaveBeenCalledTimes(2);
    expect(refreshCalendar).toHaveBeenLastCalledWith({ force: true });
  });
});
