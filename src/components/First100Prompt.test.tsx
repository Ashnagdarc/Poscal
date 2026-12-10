import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const DISMISS_KEY = "poscal:first100-prompt-dismissed";

const { refs, state } = vi.hoisted(() => {
  const refs = {
    first100: {
      seatMap: { _path: "first100.seatMap" },
      mySeat: { _path: "first100.mySeat" },
    },
  };
  return {
    refs,
    state: {
      seatMap: { seatsTaken: 12, seatsLeft: 88, limit: 100 },
      mySeat: undefined as
        | { seat: number | null; status: string; creditedUntilMs: number | null }
        | undefined,
      auth: { user: null as { email?: string } | null },
    },
  };
});

vi.mock("../../convex/_generated/api", () => ({ api: refs, internal: refs }));

vi.mock("convex/react", () => ({
  useQuery: (fn: unknown) =>
    fn === refs.first100.seatMap
      ? state.seatMap
      : fn === refs.first100.mySeat
        ? state.mySeat
        : undefined,
  useMutation: () => undefined,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => state.auth,
}));

const First100Prompt = (await import("./First100Prompt")).First100Prompt;

const renderPrompt = (path = "/") =>
  act(() => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <First100Prompt />
      </MemoryRouter>,
    );
  });

beforeEach(() => {
  localStorage.clear();
  state.seatMap = { seatsTaken: 12, seatsLeft: 88, limit: 100 };
  state.mySeat = undefined;
  state.auth = { user: null };
});

describe("greeting an opener", () => {
  it("appears while seats remain", () => {
    renderPrompt();
    expect(screen.getByText(/the first 100 get a free week of pro/i)).toBeInTheDocument();
    expect(screen.getByText("88")).toBeInTheDocument();
    expect(screen.getByText(/seats left/i)).toBeInTheDocument();
  });

  it("sends the single button to the seat page", () => {
    renderPrompt();
    const claim = screen.getByRole("link", { name: /claim my seat/i });
    expect(claim).toHaveAttribute("href", "/first100");
  });

  it("waits for a signed-in opener's seat status before greeting them", () => {
    state.auth = { user: { email: "holder@example.com" } };
    state.mySeat = undefined;
    renderPrompt();
    expect(screen.queryByText(/the first 100 get a free week of pro/i)).not.toBeInTheDocument();
  });
});

describe("staying shut", () => {
  it("disappears once the hundred seats are gone", () => {
    state.seatMap = { seatsTaken: 100, seatsLeft: 0, limit: 100 };
    renderPrompt();
    expect(screen.queryByText(/the first 100 get a free week of pro/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /claim my seat/i })).not.toBeInTheDocument();
  });

  it("never asks someone who already holds a seat", () => {
    state.auth = { user: { email: "holder@example.com" } };
    state.mySeat = { seat: 4, status: "reserved", creditedUntilMs: null };
    renderPrompt();
    expect(screen.queryByText(/the first 100 get a free week of pro/i)).not.toBeInTheDocument();
  });

  it("never asks someone who has already spent their week", () => {
    state.auth = { user: { email: "spent@example.com" } };
    state.mySeat = { seat: 4, status: "redeemed", creditedUntilMs: 1 };
    renderPrompt();
    expect(screen.queryByText(/the first 100 get a free week of pro/i)).not.toBeInTheDocument();
  });

  it("stays away from the page that is already open", () => {
    renderPrompt("/first100");
    expect(screen.queryByText(/the first 100 get a free week of pro/i)).not.toBeInTheDocument();
  });

  it("stops asking for good once dismissed", () => {
    localStorage.setItem(DISMISS_KEY, "1");
    renderPrompt();
    expect(screen.queryByText(/the first 100 get a free week of pro/i)).not.toBeInTheDocument();
  });

  it("remembers a dismissal for the next open", () => {
    renderPrompt();
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /dismiss the free pro offer/i }));
    });
    expect(localStorage.getItem(DISMISS_KEY)).toBe("1");
    expect(screen.queryByText(/the first 100 get a free week of pro/i)).not.toBeInTheDocument();
  });
});

describe("prompt craft", () => {
  const source = readFileSync("src/components/First100Prompt.tsx", "utf8");

  it("keeps the seat count in tabular figures", () => {
    expect(source).toMatch(/tabular-nums/);
  });

  it("never drops below the 13 pixel floor", () => {
    expect(source).not.toMatch(/text-\[1[0-2]px\]/);
    expect(source).not.toMatch(/text-(xs|xxs)\b(?!\w)/);
  });

  it("gives the claim button a real touch target", () => {
    expect(source).toMatch(/h-1(1|2|4)/);
  });
});