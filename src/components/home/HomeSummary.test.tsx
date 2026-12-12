import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { HomeSummary } from "./HomeSummary";
import type { JournalMonthPoint } from "@/hooks/queries/use-journal-monthly-series";

const auth = vi.hoisted(() => ({ user: { id: "u1", full_name: "Daniel Ash" } as unknown }));
const journal = vi.hoisted(() => ({
  activeJournalId: "j1",
  isLoading: false,
  needsOnboarding: false,
}));
const series = vi.hoisted(() => ({
  months: [] as JournalMonthPoint[],
  isLoading: false,
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("@/contexts/JournalContext", () => ({ useJournal: () => journal }));
vi.mock("@/contexts/CurrencyContext", () => ({ useCurrency: () => ({ currency: { symbol: "$" } }) }));
vi.mock("@/hooks/queries/use-journal-monthly-series", () => ({
  useJournalMonthlySeries: () => series,
}));

const month = (label: string, netPnl: number, closedTrades: number): JournalMonthPoint => ({
  key: label,
  label,
  netPnl,
  closedTrades,
});

const renderSummary = () =>
  render(
    <MemoryRouter>
      <HomeSummary />
    </MemoryRouter>,
  );

describe("HomeSummary", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    localStorage.removeItem("monthlyGoalAmount");
    auth.user = { id: "u1", full_name: "Daniel Ash" };
    journal.activeJournalId = "j1";
    journal.isLoading = false;
    journal.needsOnboarding = false;
    series.months = [];
    series.isLoading = false;
  });

  it("invites guests in instead of showing an empty summary", () => {
    auth.user = null;
    renderSummary();

    expect(screen.getByText("Sign in to see it")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sign in/ })).toHaveAttribute(
      "href",
      "/signin?returnTo=/",
    );
    expect(screen.queryByText(/Net profit/)).not.toBeInTheDocument();
  });

  it("sends the position size tile to the calculator page", () => {
    series.months = [month("Nov", 0, 2), month("Dec", 1280, 6)];
    renderSummary();

    expect(screen.getByRole("link", { name: /Position size/ })).toHaveAttribute(
      "href",
      "/calculator",
    );
    expect(screen.getByRole("link", { name: /Journal/ })).toHaveAttribute("href", "/journal");
  });

  it("asks for an account before it asks for trades", () => {
    journal.needsOnboarding = true;
    renderSummary();

    expect(screen.getByText("Add a trading account")).toBeInTheDocument();
    expect(screen.queryByText("No closed trades yet")).not.toBeInTheDocument();
  });

  it("collapses to one prompt instead of a screen of zeros", () => {
    series.months = [month("Dec", 0, 0)];
    renderSummary();

    expect(screen.getByText("No closed trades yet")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText("Dec · Net profit")).not.toBeInTheDocument();
  });

  it("shows the current month with a delta only when it moved", () => {
    series.months = [month("Nov", 0, 0), month("Dec", 1280, 15)];
    const moved = renderSummary();
    expect(screen.getByText("Dec · Net profit")).toBeInTheDocument();
    expect(screen.getByText("+$1,280.00 vs Nov")).toBeInTheDocument();
    moved.unmount();

    series.months = [month("Nov", 1280, 8), month("Dec", 1280, 6)];
    renderSummary();
    expect(screen.queryByText(/vs Nov/)).not.toBeInTheDocument();
  });

  it("keeps the trend when the deployed calendar reports profit without a count", () => {
    series.months = [month("Jul", 1017.05, 0), month("Aug", 1326.25, 0)];
    renderSummary();

    expect(screen.getByText("Aug · Net profit")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Journal/ })).toHaveTextContent("Open");
    expect(screen.queryByText(/0 trades/)).not.toBeInTheDocument();
  });

  it("counts closed trades across the whole window", () => {
    series.months = [month("Oct", 310.9, 4), month("Nov", 0, 0), month("Dec", 0, 0)];
    renderSummary();

    expect(screen.getByText("4 trades")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Net P&L by month: Oct +$310.90, Nov $0.00, Dec $0.00",
    );
  });

  it("asks for a goal before it draws one", () => {
    renderSummary();

    expect(screen.getByRole("button", { name: /Set a monthly goal/ })).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("tracks the month against the goal the reader set", () => {
    series.months = [month("Nov", 0, 2), month("Dec", 1280, 6)];
    renderSummary();

    fireEvent.click(screen.getByRole("button", { name: /Set a monthly goal/ }));
    fireEvent.change(screen.getByLabelText(/Monthly goal/), { target: { value: "2000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "64");
    expect(screen.getByText("$2,000.00")).toBeInTheDocument();
    expect(screen.getByText("$720.00 remaining")).toBeInTheDocument();
    expect(localStorage.getItem("monthlyGoalAmount")).toBe("2000");
  });

  it("shows nothing owed once the month passes the goal", () => {
    series.months = [month("Dec", 2400, 9)];
    localStorage.setItem("monthlyGoalAmount", "2000");
    renderSummary();

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByText("Goal reached")).toBeInTheDocument();
  });
});
