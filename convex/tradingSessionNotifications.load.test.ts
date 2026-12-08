// @vitest-environment edge-runtime
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// London opens 08:00 UTC; a tick 10 s later sits inside the grace window.
const LONDON_OPEN = Date.UTC(2026, 11, 8, 8, 0, 10);
// 20:05 in Lagos (UTC+1), so 19:05 UTC.
const LAGOS_DUE = Date.UTC(2026, 11, 8, 19, 5);
// 20:05 in Tokyo (UTC+9), so 11:05 UTC.
const TOKYO_DUE = Date.UTC(2026, 11, 8, 11, 5);
// 03:20 UTC: 04:20 in Lagos, 12:20 in Tokyo. Nobody's evening.
const NOBODY_DUE = Date.UTC(2026, 11, 8, 3, 20);

const JOURNAL_GATE_KEY = "journal-reminder-utc-hours";

type TestCtx = TestConvex<typeof schema>;

const seedDevice = async (
  t: TestCtx,
  input: {
    userId: string;
    timezone?: string;
    isActive?: boolean;
    journalLogRemindersEnabled?: boolean;
    tradingSessionAlertsEnabled?: boolean;
  },
) =>
  t.run(async (ctx) => {
    await ctx.db.insert("pushSubscriptions", {
      userId: input.userId,
      endpoint: `https://push.example/${input.userId}`,
      p256dhKey: "key",
      authKey: "auth",
      isActive: input.isActive ?? true,
      createdAtMs: LONDON_OPEN - 24 * HOUR,
      updatedAtMs: LONDON_OPEN - 24 * HOUR,
      lastVerifiedAtMs: null,
    });
    await ctx.db.insert("profiles", {
      externalUserId: input.userId,
      email: `${input.userId}@example.com`,
      timezone: input.timezone ?? null,
      journalLogRemindersEnabled: input.journalLogRemindersEnabled,
      tradingSessionAlertsEnabled: input.tradingSessionAlertsEnabled,
      createdAtMs: LONDON_OPEN - 24 * HOUR,
      updatedAtMs: LONDON_OPEN - 24 * HOUR,
    });
  });

const queuedPushes = async (t: TestCtx) =>
  t.query(async (ctx) => {
    const rows = (await ctx.db.query("notificationQueue").collect()) as Array<{
      userId: string | null;
      channel: string;
      tag: string | null;
    }>;
    return rows.filter((row) => row.channel === "push");
  });

const readSweepState = async (t: TestCtx) =>
  t.query(async (ctx) => {
    const rows = (await ctx.db.query("alertSweepState").collect()) as Array<{
      key: string;
      valueString: string | null;
      valueNumber: number | null;
    }>;
    return rows;
  });

const runJournalTick = async (t: TestCtx, nowMs: number) => {
  const result = await t.mutation(internal.tradingSessionNotifications.enqueueDueJournalLogReminders, {
    nowMs,
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return result;
};

const runSessionTick = async (t: TestCtx, nowMs: number) => {
  const result = await t.mutation(internal.tradingSessionNotifications.enqueueDueSessionAlert, { nowMs });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return result;
};

describe("trading session open alerts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(LONDON_OPEN);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("queues one push per active device whose owner kept session alerts on", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "session-on" });
    await seedDevice(t, { userId: "session-off", tradingSessionAlertsEnabled: false });
    await seedDevice(t, { userId: "session-dead", isActive: false });

    const result = await runSessionTick(t, LONDON_OPEN);

    expect(result).toMatchObject({ queued: 1, sessionId: "london", walked: true });
    expect((await queuedPushes(t)).map((row) => row.userId)).toEqual(["session-on"]);
  });

  it("does not walk the devices again on the next tick of the same session", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "session-first" });

    await runSessionTick(t, LONDON_OPEN);
    expect(await queuedPushes(t)).toHaveLength(1);

    // A device that appeared after the walk must not be reached by the repeat tick:
    // the walk happened at all, not merely deduplicated.
    await seedDevice(t, { userId: "session-late" });
    const second = await runSessionTick(t, LONDON_OPEN + MINUTE);

    expect(second).toMatchObject({ queued: 0, sessionId: "london", walked: false });
    expect((await queuedPushes(t)).map((row) => row.userId)).toEqual(["session-first"]);
  });

  it("waits for the last device page before claiming the session", async () => {
    const t = convexTest(schema, modules);
    for (let index = 0; index < 45; index += 1) {
      await seedDevice(t, { userId: `session-page-${index}` });
    }

    await t.mutation(internal.tradingSessionNotifications.enqueueDueSessionAlert, { nowMs: LONDON_OPEN });
    expect(await readSweepState(t)).toEqual([]);

    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await queuedPushes(t)).toHaveLength(45);
    expect(await readSweepState(t)).toEqual([
      expect.objectContaining({ key: "session-alert-london", valueString: "2026-12-08" }),
    ]);
  });
});

describe("journal log reminders", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(LAGOS_DUE);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("nudges an owner whose local clock reads eight in the evening", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "lagos-user", timezone: "Africa/Lagos" });

    const result = await runJournalTick(t, LAGOS_DUE);

    expect(result).toMatchObject({ queued: 1, checked: 1, walked: true, rebuildScheduled: true });
    const tags = (await queuedPushes(t)).map((row) => row.tag ?? "");
    expect(tags).toHaveLength(1);
    expect(tags[0]).toMatch(/^journal-log-journal-log-lagos-user-2026-12-08-push-/);
  });

  it("builds a gate that lists the due hours of every zone and skips the rest", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "lagos-gate", timezone: "Africa/Lagos" });
    await seedDevice(t, { userId: "tokyo-gate", timezone: "Asia/Tokyo" });

    await t.mutation(internal.tradingSessionNotifications.rebuildJournalReminderGate, { nowMs: LAGOS_DUE });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const gate = await readSweepState(t);
    // Both edges are widened by an hour so a daylight-saving shift cannot hide a zone.
    expect(gate.find((row) => row.key === JOURNAL_GATE_KEY)?.valueString).toBe("10,11,12,18,19,20");

    const idle = await runJournalTick(t, NOBODY_DUE);
    expect(idle).toMatchObject({ queued: 0, checked: 0, walked: false, rebuildScheduled: false });
    expect(await queuedPushes(t)).toEqual([]);
  });

  it("nudges only the zone whose evening it is", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "lagos-only", timezone: "Africa/Lagos" });
    await seedDevice(t, { userId: "tokyo-only", timezone: "Asia/Tokyo" });

    await t.mutation(internal.tradingSessionNotifications.rebuildJournalReminderGate, { nowMs: LAGOS_DUE });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    await runJournalTick(t, LAGOS_DUE);
    expect((await queuedPushes(t)).map((row) => row.userId)).toEqual(["lagos-only"]);

    await runJournalTick(t, TOKYO_DUE);
    expect((await queuedPushes(t)).map((row) => row.userId).sort()).toEqual([
      "lagos-only",
      "tokyo-only",
    ]);
  });

  it("leaves an owner who turned evening reminders out of the queue", async () => {
    const t = convexTest(schema, modules);
    await seedDevice(t, { userId: "lagos-quiet", timezone: "Africa/Lagos", journalLogRemindersEnabled: false });

    await runJournalTick(t, LAGOS_DUE);

    expect(await queuedPushes(t)).toEqual([]);
  });
});
