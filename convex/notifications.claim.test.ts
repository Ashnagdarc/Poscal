// @vitest-environment edge-runtime
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const NOW = 1_765_000_000_000;
const MINUTE = 60 * 1000;
const STALE_AFTER_MS = 5 * MINUTE;

type TestCtx = TestConvex<typeof schema>;

type SeedRow = {
  channel?: "push" | "email" | "in_app";
  status?: "pending" | "processing" | "sent" | "failed";
  scheduledForMs?: number | null;
  processingStartedAtMs?: number | null;
  attempts?: number;
};

const seed = async (t: TestCtx, overrides: SeedRow = {}) =>
  t.run(async (ctx) =>
    ctx.db.insert("notificationQueue", {
      userId: "user-1",
      channel: overrides.channel ?? "push",
      title: "Title",
      body: "Body",
      status: overrides.status ?? "pending",
      recipientEmail: null,
      tag: null,
      data: null,
      scheduledForMs: overrides.scheduledForMs === undefined ? null : overrides.scheduledForMs,
      processingStartedAtMs: overrides.processingStartedAtMs ?? null,
      attempts: overrides.attempts ?? 0,
      errorMessage: null,
      createdAtMs: NOW - MINUTE,
      updatedAtMs: NOW - MINUTE,
    }),
  );

const readRow = async (t: TestCtx, id: string) =>
  t.query(async (ctx) => {
    const row = await ctx.db.get(id as never);
    return {
      status: (row as any)?.status as string,
      attempts: (row as any)?.attempts as number,
      processingStartedAtMs: (row as any)?.processingStartedAtMs as number | null,
    };
  });

const claim = async (t: TestCtx, limit = 20) => {
  const rows = await t.mutation(internal.notifications.claimPendingBatch, { limit });
  return rows as Array<{ _id: string; channel: string; status: string }>;
};

describe("notification claim batch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("claims due rows and leaves a future one queued", async () => {
    const t = convexTest(schema, modules);
    const immediate = await seed(t, {});
    const overdue = await seed(t, { scheduledForMs: NOW - MINUTE });
    await seed(t, { scheduledForMs: NOW + 10 * MINUTE });

    const claimed = await claim(t);

    expect(claimed.map((row) => row._id).sort()).toEqual([immediate, overdue].sort());
    expect(claimed.every((row) => row.status === "processing")).toBe(true);
  });

  it("hands a stale row back to the queue instead of squeezing it into the claim", async () => {
    const t = convexTest(schema, modules);
    const due = await seed(t, {});
    const stuck = await seed(t, {
      status: "processing",
      processingStartedAtMs: NOW - 2 * STALE_AFTER_MS,
      attempts: 1,
    });

    const claimed = await claim(t);

    // The claim only touches the pending range, so a rescued row waits for the
    // reclaim step rather than costing this transaction a read of that range.
    expect(claimed.map((row) => row._id)).toEqual([due]);
    expect(await readRow(t, stuck)).toEqual({
      status: "processing",
      attempts: 1,
      processingStartedAtMs: NOW - 2 * STALE_AFTER_MS,
    });
  });

  it("reclaims a stale row and leaves one that is still being sent", async () => {
    const t = convexTest(schema, modules);
    const stuck = await seed(t, {
      status: "processing",
      processingStartedAtMs: NOW - 2 * STALE_AFTER_MS,
      attempts: 1,
    });
    const inFlight = await seed(t, {
      status: "processing",
      processingStartedAtMs: NOW - MINUTE,
      attempts: 1,
    });

    const result = await t.mutation(internal.notifications.reclaimStaleProcessing, {
      staleAfterMs: STALE_AFTER_MS,
      limit: 20,
    });

    expect(result).toEqual({ reclaimed: 1 });
    expect(await readRow(t, stuck)).toEqual({
      status: "pending",
      attempts: 1,
      processingStartedAtMs: null,
    });
    expect(await readRow(t, inFlight)).toEqual({
      status: "processing",
      attempts: 1,
      processingStartedAtMs: NOW - MINUTE,
    });
  });

  it("claims a full batch even when the front of the queue is inbox rows", async () => {
    const t = convexTest(schema, modules);
    // Inbox rows sort ahead of the pushes: an unfiltered scan of a fixed prefix
    // would spend the whole batch on rows the worker must skip.
    for (let index = 0; index < 100; index += 1) {
      await seed(t, { channel: "in_app", scheduledForMs: null });
    }
    for (let index = 0; index < 20; index += 1) {
      await seed(t, { channel: "push", scheduledForMs: NOW - MINUTE });
    }

    const claimed = await claim(t, 20);

    expect(claimed).toHaveLength(20);
    expect(claimed.every((row) => row.channel === "push")).toBe(true);
  });
});
