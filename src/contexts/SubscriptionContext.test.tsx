import React from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SubscriptionProvider, useSubscription } from "./SubscriptionContext";

const harness = vi.hoisted(() => ({
  auth: {
    user: null as null | { id: string },
    loading: false,
    authMode: "signed_out",
    backendAvailability: "online",
    isOffline: false,
    viewerSubscription: null,
  },
  queries: [] as { name: string; args: unknown }[],
}));

vi.mock("@convex-dev/auth/react", () => ({
  useConvexAuth: () => ({ isAuthenticated: false, isLoading: false }),
}));

vi.mock("../../convex/_generated/api", () => ({
  api: {
    users: { viewer: { name: "users:viewer" } },
    proBilling: { entitlements: { name: "proBilling:entitlements" } },
  },
}));

vi.mock("convex/react", () => ({
  useQuery: (key: { name: string }, args: unknown) => {
    if (args !== "skip") harness.queries.push({ name: key.name, args });
    return undefined;
  },
  ConvexReactClient: class ConvexReactClient {},
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => harness.auth,
}));

function Probe() {
  const { isPaid, isLoading, subscriptionTier } = useSubscription();
  return (
    <div>
      paid:{String(isPaid)} loading:{String(isLoading)} tier:{subscriptionTier}
    </div>
  );
}

beforeEach(() => {
  harness.queries.length = 0;
  harness.auth = {
    user: null,
    loading: false,
    authMode: "signed_out",
    backendAvailability: "online",
    isOffline: false,
    viewerSubscription: null,
  };
});
afterEach(() => {
  vi.useRealTimers();
});

describe("SubscriptionProvider", () => {
  it("stays on the free tier when nobody is signed in", () => {
    render(
      <SubscriptionProvider>
        <Probe />
      </SubscriptionProvider>,
    );

    expect(screen.getByText(/paid:false/)).toBeInTheDocument();
    expect(screen.getByText(/tier:free/)).toBeInTheDocument();
  });

  it("keeps one entitlement query across clock ticks", () => {
    harness.auth = {
      user: { id: "user-1" },
      loading: false,
      authMode: "online_authenticated",
      backendAvailability: "online",
      isOffline: false,
      viewerSubscription: null,
    };
    vi.useFakeTimers();
    render(
      <SubscriptionProvider>
        <Probe />
      </SubscriptionProvider>,
    );
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    const keys = harness.queries
      .filter((query) => query.name === "proBilling:entitlements")
      .map((query) => JSON.stringify(query.args));

    expect(keys.length).toBeGreaterThan(1);
    expect(new Set(keys)).toEqual(new Set(["{}"]));
  });
});
