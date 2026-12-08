// @vitest-environment edge-runtime
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const NOW = 1_765_000_000_000;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type TestCtx = TestConvex<typeof schema>;

const seedRelease = async (
  t: TestCtx,
  input: { scheduledAtMs: number; impact?: string; event?: string; externalId?: string; actual?: string },
) =>
  t.run(async (ctx) =>
    ctx.db.insert("economicEvents", {
      externalId: input.externalId ?? `ff-${Math.random().toString(36).slice(2)}`,
      country: "US",
      event: input.event ?? "Non-Farm Payrolls",
      impact: input.impact ?? "high",
      scheduledAtMs: input.scheduledAtMs,
      actual: input.actual ?? null,
      ingestedAtMs: NOW - HOUR,
    }),
  );

const seedDevice = async (
  t: TestCtx,
  input: { userId: string; isActive?: boolean; newsAlertsEnabled?: boolean },
) =>
  t.run(async (ctx) => {
    const deviceId = await ctx.db.insert("pushSubscriptions", {
      userId: input.userId,
      endpoint: `https://push.example/${input.userId}`,
      p256dhKey: "key",
      authKey: "auth",
      isActive: input.isActive ?? true,
      createdAtMs: NOW - DAY,
      updatedAtMs: NOW - DAY,
      lastVerifiedAtMs: null,
    });
    if (input.newsAlertsEnabled !== undefined) {
      await ctx.db.insert("profiles", {
        externalUserId: input.userId,
        email: `${input.userId}@example.com`,
        newsAlertsEnabled: input.newsAlertsEnabled,
        createdAtMs: NOW - DAY,
        updatedAtMs: NOW - DAY,
      });
    }
    return deviceId;
  });

type QueuedAlert = {
  userId: string | null;
  channel: string;
  tag: string | null;
  scheduledForMs: number | null;
};

const queuedAlerts = async (t: TestCtx): Promise<QueuedAlert[]> =>
  t.query(async (ctx) => {
    const rows = (await ctx.db.query("notificationQueue").collect()) as Array<{
      userId: string | null;
      channel: string;
      tag: string | null;
      scheduledForMs: number | null;
    }>;
    return rows.map((row) => ({
      userId: row.userId,
      channel: row.channel,
      tag: row.tag,
      scheduledForMs: row.scheduledForMs,
    }));
  });

const readRelease = async (t: TestCtx, id: string) =>
  t.query(async (ctx) => {
    const row = await ctx.db.get(id as never);
    return {
      scheduledAtMs: (row as any)?.scheduledAtMs as number,
      ingestedAtMs: (row as any)?.ingestedAtMs as number,
      alertsQueuedForMs: ((row as any)?.alertsQueuedForMs ?? null) as number | null,
    };
  });

const tick = async (t: TestCtx, nowMs = NOW) => {
  const result = await t.mutation(internal.news.enqueueDueCalendarAlerts, { nowMs });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return result;
};

describe("economic calendar alert fan-out", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not queue a release that is still days away", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "device-days" });
    await seedRelease(t, { scheduledAtMs: NOW + 3 * DAY });

    const result = await tick(t);

    expect(result).toEqual({ scheduled: 0 });
    expect(await queuedAlerts(t)).toEqual([]);
  });

  it("queues one immediate push per active device once the release enters the lead window", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "device-no-profile" });
    await seedDevice(t, { userId: "device-opted-in", newsAlertsEnabled: true });
    await seedRelease(t, { scheduledAtMs: NOW + 10 * MINUTE });

    const result = await tick(t);

    expect(result).toEqual({ scheduled: 1 });
    const rows = await queuedAlerts(t);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.userId).sort()).toEqual([
      "device-no-profile",
      "device-opted-in",
    ]);
    expect(rows.every((row) => row.channel === "push")).toBe(true);
    expect(rows.every((row) => row.scheduledForMs === null)).toBe(true);
  });

  it("skips a device whose owner turned news alerts off", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "device-alerts-on" });
    await seedDevice(t, { userId: "device-alerts-off", newsAlertsEnabled: false });
    await seedDevice(t, { userId: "device-dead", isActive: false });
    await seedRelease(t, { scheduledAtMs: NOW + 5 * MINUTE });

    await tick(t);

    const rows = await queuedAlerts(t);
    expect(rows.map((row) => row.userId)).toEqual(["device-alerts-on"]);
  });

  it("ignores a release that started before the grace window", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "device-late" });
    await seedRelease(t, { scheduledAtMs: NOW - 2 * HOUR });

    const result = await tick(t, NOW + 2 * HOUR + 31 * MINUTE);

    expect(result).toEqual({ scheduled: 0 });
    expect(await queuedAlerts(t)).toEqual([]);
  });

  it("claims the release so the next minute cannot start a second walk", async () => {
    const t = convexTest(schema, modules);
    const releaseId = await seedRelease(t, { scheduledAtMs: NOW + 8 * MINUTE });
    await seedDevice(t, { userId: "device-claim" });

    const first = await t.mutation(internal.news.enqueueDueCalendarAlerts, { nowMs: NOW });
    expect(first).toEqual({ scheduled: 1 });

    // Same clock, walk not yet drained: the claim must already be visible.
    const second = await t.mutation(internal.news.enqueueDueCalendarAlerts, { nowMs: NOW });
    expect(second).toEqual({ scheduled: 0 });

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await readRelease(t, releaseId)).alertsQueuedForMs).toBe(NOW + 8 * MINUTE);
    expect(await queuedAlerts(t)).toHaveLength(1);
  });

  it("alerts again when the feed corrects a release time", async () => {
    const t = convexTest(schema, modules);
    const releaseId = await seedRelease(t, { scheduledAtMs: NOW + 9 * MINUTE });
    await seedDevice(t, { userId: "device-corrected" });

    await tick(t);
    expect(await queuedAlerts(t)).toHaveLength(1);

    await t.run(async (ctx) => {
      await ctx.db.patch(releaseId, { scheduledAtMs: NOW + 40 * MINUTE });
    });
    const result = await tick(t, NOW + 26 * MINUTE);

    expect(result).toEqual({ scheduled: 1 });
    const rows = await queuedAlerts(t);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.tag)).size).toBe(2);
  });

  it("pages through every device when one transaction cannot hold them", async () => {
    const t = convexTest(schema, modules);
    await seedRelease(t, { scheduledAtMs: NOW + 6 * MINUTE });
    const deviceCount = SUBSCRIBER_PAGE_OVERFLOW;
    for (let index = 0; index < deviceCount; index += 1) {
      await seedDevice(t, { userId: `device-page-${index}` });
    }

    await tick(t);

    const rows = await queuedAlerts(t);
    expect(rows).toHaveLength(deviceCount);
    expect(new Set(rows.map((row) => row.userId)).size).toBe(deviceCount);
  });

  it("leaves an unchanged release alone instead of rewriting it on every ingest", async () => {
    const t = convexTest(schema, modules);
    const releaseId = await seedRelease(t, {
      scheduledAtMs: NOW + DAY,
      externalId: FEED_EXTERNAL_ID,
      actual: "4.1%",
    });

    await t.mutation(internal.news.upsertEventsBatch, {
      events: [feedRow({ actual: "4.1%" })],
    });

    expect((await readRelease(t, releaseId)).ingestedAtMs).toBe(NOW - HOUR);
  });

  it("patches a release when the feed reports a new figure", async () => {
    const t = convexTest(schema, modules);
    const releaseId = await seedRelease(t, {
      scheduledAtMs: NOW + DAY,
      externalId: FEED_EXTERNAL_ID,
      actual: "4.1%",
    });

    await t.mutation(internal.news.upsertEventsBatch, {
      events: [feedRow({ actual: "4.3%" })],
    });

    const row = await t.query(async (ctx) => ctx.db.get(releaseId as never));
    expect((row as any)?.actual).toBe("4.3%");
    expect((row as any)?.ingestedAtMs).toBeGreaterThan(NOW - HOUR);
  });
});

const SUBSCRIBER_PAGE_OVERFLOW = 45;
const FEED_EXTERNAL_ID = "ff-fixed-external-id";

type FeedRow = {
  externalId: string;
  country: string;
  event: string;
  impact: string;
  scheduledAtMs: number;
  actual: string | null;
  estimate: string | null;
  previous: string | null;
  unit: string | null;
  detailUrl: string | null;
};

function feedRow(overrides: Partial<FeedRow> = {}): FeedRow {
  return { ...FEED_BASE, ...overrides };
}

const FEED_BASE: FeedRow = {
  externalId: FEED_EXTERNAL_ID,
  country: "US",
  event: "Non-Farm Payrolls",
  impact: "high",
  scheduledAtMs: NOW + DAY,
  actual: null,
  estimate: null,
  previous: null,
  unit: null,
  detailUrl: null,
};
