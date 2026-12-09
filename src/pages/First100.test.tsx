import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const WEEK_END = new Date("2027-01-08T00:00:00Z").getTime();

const { refs, state } = vi.hoisted(() => {
  const refs = {
    first100: {
      seatMap: { _path: "first100.seatMap" },
      mySeat: { _path: "first100.mySeat" },
      claim: { _path: "first100.claim" },
      redeem: { _path: "first100.redeem" },
    },
  };
  return {
    refs,
    state: {
      seatMap: { seatsTaken: 12, seatsLeft: 88, limit: 100 },
      mySeat: {
        seat: null as number | null,
        status: "none" as string,
        creditedUntilMs: null as number | null,
      },
      auth: { user: null as { email?: string } | null },
      claim: null as unknown,
      redeem: null as unknown,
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
  useMutation: (fn: unknown) =>
    fn === refs.first100.claim ? state.claim : state.redeem,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => state.auth,
}));

const First100 = (await import("./First100")).default;

const fillAndSend = async (email: string) => {
  const input = screen.getByLabelText("Email address");
  await act(async () => {
    fireEvent.change(input, { target: { value: email } });
  });
  await act(async () => {
    fireEvent.submit(screen.getByRole("button", { name: /reserve my seat/i }));
  });
};

beforeEach(() => {
  state.seatMap = { seatsTaken: 12, seatsLeft: 88, limit: 100 };
  state.mySeat = { seat: null, status: "none", creditedUntilMs: null };
  state.auth = { user: null };
  state.claim = vi.fn();
  state.redeem = vi.fn();
});

const renderPage = () => {
  let view!: ReturnType<typeof render>;
  act(() => {
    view = render(
      <MemoryRouter>
        <First100 />
      </MemoryRouter>,
    );
  });
  return view;
};

describe("the seat counter", () => {
  it("leads with how many seats are left", () => {
    renderPage();
    expect(screen.getByText("88")).toBeInTheDocument();
    expect(screen.getByText(/seats left of 100/i)).toBeInTheDocument();
  });

  it("says so when there are none left", () => {
    state.seatMap = { seatsTaken: 100, seatsLeft: 0, limit: 100 };
    renderPage();
    expect(screen.getByText(/all 100 seats are gone/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reserve my seat/i })).not.toBeInTheDocument();
  });
});

describe("reserving", () => {
  it("shows the seat number a fresh address was given", async () => {
    (state.claim as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, seat: 7, reason: "reserved" });
    renderPage();
    await fillAndSend("  Trader@Example.com ");

    expect(state.claim).toHaveBeenCalledWith({ email: "Trader@Example.com" });
    expect(screen.getByText(/Seat #7 is yours/i)).toBeInTheDocument();
    expect(screen.getByText(/sign up with that address/i)).toBeInTheDocument();
  });

  it("returns the seat an address already holds", async () => {
    (state.claim as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: false, seat: 3, reason: "duplicate" });
    renderPage();
    await fillAndSend("same@example.com");
    expect(screen.getByText(/already reserved/i)).toBeInTheDocument();
    expect(screen.getByText(/Seat #3/i)).toBeInTheDocument();
  });

  it("refuses politely when the list is full", async () => {
    (state.claim as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: false, reason: "full" });
    renderPage();
    await fillAndSend("late@example.com");
    expect(screen.getByRole("status").textContent).toMatch(/all 100 seats are gone/i);
  });

  it("asks a scripted sender to wait", async () => {
    (state.claim as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: false, reason: "throttled" });
    renderPage();
    await fillAndSend("bot@example.com");
    expect(screen.getByRole("status").textContent).toMatch(/try again in a moment/i);
  });

  it("keeps a honeypot out of a human's way", () => {
    renderPage();
    const trap = document.querySelector<HTMLInputElement>('input[name="company"]');
    expect(trap).toBeInTheDocument();
    expect(trap?.getAttribute("tabindex")).toBe("-1");
    expect(trap?.closest("[aria-hidden='true']")).not.toBeNull();
  });
});

describe("redeeming the week", () => {
  it("lets the signed-in holder spend a reserved seat", async () => {
    state.auth = { user: { email: "holder@example.com" } };
    state.mySeat = { seat: 5, status: "reserved", creditedUntilMs: null };
    (state.redeem as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, reason: "redeemed", creditedUntilMs: WEEK_END });
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /redeem my week/i }));
    });

    expect(state.redeem).toHaveBeenCalledWith({});
    expect(screen.getByText(/banked until 8 Jan 2027/i)).toBeInTheDocument();
  });

  it("shows an already-spent seat without a second way to spend it", () => {
    state.auth = { user: { email: "spent@example.com" } };
    state.mySeat = { seat: 5, status: "redeemed", creditedUntilMs: WEEK_END };
    renderPage();

    expect(screen.getByText(/banked until 8 Jan 2027/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /redeem my week/i })).not.toBeInTheDocument();
  });

  it("tells a signed-in stranger that no seat matches their address", () => {
    state.auth = { user: { email: "stranger@example.com" } };
    renderPage();
    expect(screen.getByRole("button", { name: /reserve my seat/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /redeem my week/i })).not.toBeInTheDocument();
  });
});

describe("one action per person", () => {
  it("shows only the redeem step to someone who already holds a seat", () => {
    state.auth = { user: { email: "holder@example.com" } };
    state.mySeat = { seat: 5, status: "reserved", creditedUntilMs: null };
    renderPage();
    expect(screen.getByRole("button", { name: /redeem my week/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reserve my seat/i })).not.toBeInTheDocument();
  });
});

describe("brand", () => {
  it("carries the Poscal mark so a shared link looks official", () => {
    renderPage();
    const marks = screen.getAllByRole("img", { name: /poscal/i });
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.every((mark) => mark.getAttribute("alt") === "Poscal")).toBe(true);
  });
});

describe("page craft", () => {
  const source = readFileSync("src/pages/First100.tsx", "utf8");

  it("keeps every number in tabular figures", () => {
    expect(source).toMatch(/tabular-nums/);
  });

  it("never drops below the 13 pixel floor", () => {
    expect(source).not.toMatch(/text-\[1[0-2]px\]/);
    expect(source).not.toMatch(/text-(xs|xxs)\b(?!\w)/);
  });

  it("gives the primary action a real touch target", () => {
    expect(source).toMatch(/h-1(2|4)|min-h-11/);
  });

  it("says what the address is used for", () => {
    expect(source).toMatch(/no newsletter/i);
  });
});
