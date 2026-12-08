import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { NOTIFICATION_PAGE_DELAY_MS, SUBSCRIBER_ALERT_PAGE_SIZE } from "./lib/notificationStaging";
import {
  JOURNAL_REMINDER_GATE_KEY,
  JOURNAL_REMINDER_GATE_TTL_MS,
  dueUtcHoursForZone,
  formatUtcHours,
  isJournalLogReminderHour,
  journalLogReminderDeliveryKey,
  parseUtcHours,
  sessionAlertDeliveryKey,
  sessionOpenDueAt,
  sessionWalkGateKey,
  utcDateKey,
  utcHourOf,
  widenUtcHours,
} from "./lib/tradingSessionAlerts";

const JOURNAL_REMINDER_PAGE_SIZE = SUBSCRIBER_ALERT_PAGE_SIZE;

type GateFields = { key: string; valueString: string | null; valueNumber: number | null };

async function readGate(ctx: MutationCtx, key: string) {
  return ctx.db.query("alertSweepState").withIndex("by_key", (q) => q.eq("key", key)).first();
}

async function writeGate(ctx: MutationCtx, input: GateFields & { nowMs: number }) {
  const existing = await readGate(ctx, input.key);
  const payload = {
    key: input.key,
    valueString: input.valueString,
    valueNumber: input.valueNumber,
    updatedAtMs: input.nowMs,
  };
  if (existing) {
    await ctx.db.patch(existing._id, payload);
    return;
  }
  await ctx.db.insert("alertSweepState", payload);
}

/**
 * Fire once when a UTC forex session opens. Idempotent via notification tag + deliveryKey.
 */
export const enqueueDueSessionAlert = internalMutation({
  args: {
    nowMs: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args): Promise<{ queued: number; sessionId: string | null; walked: boolean; scheduledFollowUp: boolean }> => {
    const now = args.nowMs ?? Date.now();
    const session = sessionOpenDueAt(now);
    if (!session) {
      return { queued: 0, sessionId: null, walked: false, scheduledFollowUp: false };
    }

    const dayKey = utcDateKey(now);
    const deliveryKey = sessionAlertDeliveryKey(session.id, dayKey);
    const gateKey = sessionWalkGateKey(session.id);
    const gate = await readGate(ctx, gateKey);

    // The grace window spans several minute ticks. Only the first one walks devices.
    if (args.cursor == null && gate?.valueString === dayKey) {
      return { queued: 0, sessionId: session.id, walked: false, scheduledFollowUp: false };
    }

    const title = `${session.label} open`;
    const body = `${session.label} is open (UTC). Review the calendar before you trade.`;

    const page = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_active", (q) => q.eq("isActive", true))
      .paginate({
        numItems: SUBSCRIBER_ALERT_PAGE_SIZE,
        cursor: args.cursor ?? null,
      });

    let queued = 0;
    for (const sub of page.page) {
      if (!sub.isActive || !sub.userId) continue;

      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_external_user_id", (q) => q.eq("externalUserId", sub.userId!))
        .first();
      if (profile?.tradingSessionAlertsEnabled === false) continue;

      const tag = `session-${deliveryKey}-${sub._id}`;
      const existing = await ctx.db
        .query("notificationQueue")
        .withIndex("by_tag", (q) => q.eq("tag", tag))
        .first();
      if (existing) continue;

      await ctx.db.insert("notificationQueue", {
        userId: sub.userId,
        channel: "push",
        title,
        body,
        status: "pending",
        recipientEmail: null,
        tag,
        data: {
          type: "trading_session",
          path: "/calendar",
          sessionId: session.id,
          url: "/calendar",
          subscriptionId: sub._id,
          displayTag: `session-${session.id}`,
        },
        scheduledForMs: null,
        processingStartedAtMs: null,
        attempts: 0,
        errorMessage: null,
        createdAtMs: now,
        updatedAtMs: now,
      });
      queued += 1;
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(NOTIFICATION_PAGE_DELAY_MS, internal.tradingSessionNotifications.enqueueDueSessionAlert, {
        nowMs: now,
        cursor: page.continueCursor,
      });
      return { queued, sessionId: session.id, walked: true, scheduledFollowUp: true };
    }

    // Stamped only once the last page is in, so an interrupted walk repeats from the
    // start instead of leaving the tail of the device list permanently unalerted.
    await writeGate(ctx, { key: gateKey, valueString: dayKey, valueNumber: now, nowMs: now });

    return { queued, sessionId: session.id, walked: true, scheduledFollowUp: false };
  },
});

/**
 * Evening nudge to log trades. Uses each profile timezone (falls back to UTC).
 * Pages active push devices; skips users who already logged a trade that local day.
 *
 * The hour gate lets a tick that cannot possibly reach anybody cost one indexed read.
 * A missing or stale gate walks anyway: reminders fail open, never silently off.
 */
export const enqueueDueJournalLogReminders = internalMutation({
  args: {
    nowMs: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    queued: number;
    checked: number;
    walked: boolean;
    rebuildScheduled: boolean;
    scheduledFollowUp: boolean;
  }> => {
    const now = args.nowMs ?? Date.now();
    const gate = await readGate(ctx, JOURNAL_REMINDER_GATE_KEY);
    const gateIsFresh =
      typeof gate?.valueNumber === "number" && now - gate.valueNumber < JOURNAL_REMINDER_GATE_TTL_MS;
    let rebuildScheduled = false;

    if (!gateIsFresh && args.cursor == null) {
      await ctx.scheduler.runAfter(0, internal.tradingSessionNotifications.rebuildJournalReminderGate, {
        nowMs: now,
      });
      rebuildScheduled = true;
    }

    if (args.cursor == null && gateIsFresh && !parseUtcHours(gate?.valueString).includes(utcHourOf(now))) {
      return { queued: 0, checked: 0, walked: false, rebuildScheduled, scheduledFollowUp: false };
    }

    const page = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_active", (q) => q.eq("isActive", true))
      .paginate({
        numItems: JOURNAL_REMINDER_PAGE_SIZE,
        cursor: args.cursor ?? null,
      });

    let queued = 0;
    let checked = 0;
    const seenUsers = new Set<string>();

    for (const sub of page.page) {
      if (!sub.isActive || !sub.userId) continue;
      if (seenUsers.has(sub.userId)) continue;
      seenUsers.add(sub.userId);
      checked += 1;

      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_external_user_id", (q) => q.eq("externalUserId", sub.userId!))
        .first();
      if (profile?.journalLogRemindersEnabled === false) continue;

      const { due, dayKey } = isJournalLogReminderHour(now, profile?.timezone ?? null);
      if (!due) continue;

      const deliveryKey = journalLogReminderDeliveryKey(sub.userId, dayKey);
      const userSubs = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_user_active", (q) => q.eq("userId", sub.userId!).eq("isActive", true))
        .take(20);
      if (userSubs.length === 0) continue;

      // Already nudged this local day on any device.
      let alreadyQueued = false;
      for (const device of userSubs) {
        const deviceTag = `journal-log-${deliveryKey}-push-${device._id}`;
        const existingDevice = await ctx.db
          .query("notificationQueue")
          .withIndex("by_tag", (q) => q.eq("tag", deviceTag))
          .first();
        if (existingDevice) {
          alreadyQueued = true;
          break;
        }
      }
      if (alreadyQueued) continue;

      // Any trade created on the local calendar day counts as "logged".
      const dayStartGuess = now - 36 * 60 * 60 * 1000;
      const recent = await ctx.db
        .query("tradingJournal")
        .withIndex("by_user_created", (q) => q.eq("userId", sub.userId!).gte("createdAtMs", dayStartGuess))
        .take(40);
      const loggedToday = recent.some((trade) => {
        const zone = profile?.timezone?.trim() || "UTC";
        try {
          const tradeDay = new Intl.DateTimeFormat("en-CA", {
            timeZone: zone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date(trade.createdAtMs));
          return tradeDay === dayKey;
        } catch {
          return utcDateKey(trade.createdAtMs) === dayKey;
        }
      });
      if (loggedToday) continue;

      for (const device of userSubs) {
        const deviceTag = `journal-log-${deliveryKey}-push-${device._id}`;
        await ctx.db.insert("notificationQueue", {
          userId: sub.userId,
          channel: "push",
          title: "Log today's trades",
          body: "Quick journal entry keeps your edge measurable. Open Poscal and log what you traded.",
          status: "pending",
          recipientEmail: null,
          tag: deviceTag,
          data: {
            type: "journal_log_reminder",
            path: "/journal",
            url: "/journal",
            subscriptionId: device._id,
            displayTag: "journal-log",
          },
          scheduledForMs: null,
          processingStartedAtMs: null,
          attempts: 0,
          errorMessage: null,
          createdAtMs: now,
          updatedAtMs: now,
        });
        queued += 1;
      }
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(NOTIFICATION_PAGE_DELAY_MS, internal.tradingSessionNotifications.enqueueDueJournalLogReminders, {
        nowMs: now,
        cursor: page.continueCursor,
      });
      return { queued, checked, walked: true, rebuildScheduled, scheduledFollowUp: true };
    }

    return { queued, checked, walked: true, rebuildScheduled, scheduledFollowUp: false };
  },
});

/**
 * Rebuilds the hour gate from the zones the reachable device owners actually live in.
 * Reads each profile once per pass and never writes one, so live client queries stay
 * cached; accumulated hours ride along in the page cursor arguments.
 */
export const rebuildJournalReminderGate = internalMutation({
  args: {
    nowMs: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
    hours: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ hours: number[]; zones: number; checked: number; scheduledFollowUp: boolean }> => {
    const now = args.nowMs ?? Date.now();
    const hours = new Set(parseUtcHours(args.hours));
    const zones = new Set<string>();
    let checked = 0;

    const page = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_active", (q) => q.eq("isActive", true))
      .paginate({
        numItems: SUBSCRIBER_ALERT_PAGE_SIZE,
        cursor: args.cursor ?? null,
      });

    for (const sub of page.page) {
      const userId = sub.userId;
      if (!sub.isActive || !userId) continue;

      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_external_user_id", (q) => q.eq("externalUserId", userId))
        .first();
      if (profile?.journalLogRemindersEnabled === false) continue;
      checked += 1;

      const zone = profile?.timezone?.trim() || "UTC";
      if (zones.has(zone)) continue;
      zones.add(zone);
      for (const hour of widenUtcHours(dueUtcHoursForZone(now, zone))) {
        hours.add(hour);
      }
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(NOTIFICATION_PAGE_DELAY_MS, internal.tradingSessionNotifications.rebuildJournalReminderGate, {
        nowMs: now,
        cursor: page.continueCursor,
        hours: formatUtcHours(hours),
      });
      return { hours: [...hours].sort((a, b) => a - b), zones: zones.size, checked, scheduledFollowUp: true };
    }

    const sorted = [...hours].sort((left, right) => left - right);
    await writeGate(ctx, {
      key: JOURNAL_REMINDER_GATE_KEY,
      valueString: formatUtcHours(sorted),
      valueNumber: now,
      nowMs: now,
    });

    return { hours: sorted, zones: zones.size, checked, scheduledFollowUp: false };
  },
});
