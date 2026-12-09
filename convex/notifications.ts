import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  NOTIFICATION_PAGE_DELAY_MS,
  STALE_RECLAIM_SCAN_LIMIT,
  selectClaimBatch,
  selectStaleProcessing,
  SUBSCRIBER_ALERT_PAGE_SIZE,
} from "./lib/notificationStaging";
import { internalMutation, internalQuery, mutation } from "./_generated/server";
import { v } from "convex/values";

const MAX_NOTIFICATION_ATTEMPTS = 3;
const nullableStringArg = v.optional(v.union(v.string(), v.null()));
const nullableNumberArg = v.optional(v.union(v.number(), v.null()));
const nullableAnyArg = v.optional(v.union(v.any(), v.null()));

export const claimPendingBatch = internalMutation({
  args: {
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    // scheduledForMs null (send now) sorts ahead of any timestamp in this index, so the
    // bound reaches immediate rows first and stops at the batch size instead of scanning
    // a fixed prefix that inbox rows can fill completely.
    const pending = await ctx.db
      .query("notificationQueue")
      .withIndex("by_status_scheduled", (q) =>
        q.eq("status", "pending").lte("scheduledForMs", now),
      )
      .filter((q) => q.neq(q.field("channel"), "in_app"))
      .take(args.limit);

    const { claim: candidates } = selectClaimBatch({ pending, now, limit: args.limit });

    for (const row of candidates) {
      await ctx.db.patch(row._id, {
        status: "processing",
        processingStartedAtMs: now,
        updatedAtMs: now,
        errorMessage: null,
      });
    }

    return candidates.map((row) => ({
      ...row,
      status: "processing" as const,
      processingStartedAtMs: now,
      updatedAtMs: now,
      errorMessage: null,
    }));
  },
});

/**
 * Hands back a send whose worker stopped before finalizing it. Kept out of the claim
 * transaction so it never reads the pending range while a subscriber sweep is writing
 * into it, which is what made the claim retry.
 */
export const reclaimStaleProcessing = internalMutation({
  args: {
    staleAfterMs: v.number(),
    limit: v.number(),
  },
  handler: async (ctx, args): Promise<{ reclaimed: number }> => {
    const now = Date.now();
    // processingStartedAtMs is not indexed, so this scans a bounded prefix of the
    // processing range; an in-flight batch is always smaller than that prefix.
    const processing = await ctx.db
      .query("notificationQueue")
      .withIndex("by_status_scheduled", (q) => q.eq("status", "processing"))
      .take(STALE_RECLAIM_SCAN_LIMIT);

    const stale = selectStaleProcessing({
      processing,
      now,
      staleAfterMs: args.staleAfterMs,
      limit: args.limit,
    });

    for (const row of stale) {
      // attempts is left alone: finalizeNotification owns the retry budget.
      await ctx.db.patch(row._id, {
        status: "pending",
        processingStartedAtMs: null,
        updatedAtMs: now,
      });
    }

    return { reclaimed: stale.length };
  },
});

export const getPushSubscription = internalQuery({
  args: {
    id: v.id("pushSubscriptions"),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row?.isActive) return null;
    return {
      _id: row._id,
      endpoint: row.endpoint,
      p256dhKey: row.p256dhKey,
      authKey: row.authKey,
    };
  },
});

/** One queue row per device. A later page continues until every active device has a row. */
export const enqueueDevicePushes = internalMutation({
  args: {
    userId: nullableStringArg,
    title: v.string(),
    body: v.string(),
    tag: v.string(),
    deliveryKey: v.string(),
    data: nullableAnyArg,
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args): Promise<{ queued: number; scheduledFollowUp: boolean }> => {
    const now = Date.now();
    const baseData = args.data && typeof args.data === "object" ? args.data : {};

    if (args.userId) {
      const rows = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_user_active", (q) => q.eq("userId", args.userId!).eq("isActive", true))
        .take(20);
      let queued = 0;
      for (const sub of rows) {
        const tag = `${args.tag}-${args.deliveryKey}-${sub._id}`;
        const existing = await ctx.db
          .query("notificationQueue")
          .withIndex("by_tag", (q) => q.eq("tag", tag))
          .first();
        if (existing) continue;
        await ctx.db.insert("notificationQueue", {
          userId: sub.userId,
          channel: "push",
          title: args.title,
          body: args.body,
          status: "pending",
          recipientEmail: null,
          tag,
          data: { ...baseData, subscriptionId: sub._id, displayTag: args.tag },
          scheduledForMs: null,
          processingStartedAtMs: null,
          attempts: 0,
          errorMessage: null,
          createdAtMs: now,
          updatedAtMs: now,
        });
        queued += 1;
      }
      return { queued, scheduledFollowUp: false };
    }

    const page = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_active", (q) => q.eq("isActive", true))
      .paginate({ numItems: SUBSCRIBER_ALERT_PAGE_SIZE, cursor: args.cursor ?? null });

    let queued = 0;
    for (const sub of page.page) {
      if (!sub.isActive) continue;
      const tag = `${args.tag}-${args.deliveryKey}-${sub._id}`;
      const existing = await ctx.db
        .query("notificationQueue")
        .withIndex("by_tag", (q) => q.eq("tag", tag))
        .first();
      if (existing) continue;
      await ctx.db.insert("notificationQueue", {
        userId: sub.userId,
        channel: "push",
        title: args.title,
        body: args.body,
        status: "pending",
        recipientEmail: null,
        tag,
        data: { ...baseData, subscriptionId: sub._id, displayTag: args.tag },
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
      await ctx.scheduler.runAfter(NOTIFICATION_PAGE_DELAY_MS, internal.notifications.enqueueDevicePushes, {
        userId: null,
        title: args.title,
        body: args.body,
        tag: args.tag,
        deliveryKey: args.deliveryKey,
        data: args.data ?? null,
        cursor: page.continueCursor,
      });
    }

    return { queued, scheduledFollowUp: !page.isDone };
  },
});

export const getUserEmail = internalQuery({
  args: {
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_external_user_id", (q) => q.eq("externalUserId", args.userId))
      .first();

    if (profile?.email) {
      return profile.email;
    }

    const user = await ctx.db.get(args.userId as Id<"users">);
    return user?.email ?? null;
  },
});

export const markSubscriptionInactive = internalMutation({
  args: {
    id: v.id("pushSubscriptions"),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) {
      return { success: false };
    }

    await ctx.db.patch(args.id, {
      isActive: false,
      updatedAtMs: Date.now(),
    });

    return { success: true };
  },
});

export const finalizeNotification = internalMutation({
  args: {
    id: v.id("notificationQueue"),
    status: v.union(v.literal("sent"), v.literal("failed")),
    errorMessage: nullableStringArg,
    retryable: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) {
      return { success: false, retried: false };
    }

    const attempts = existing.attempts + 1;
    const retry =
      args.status === "failed" &&
      args.retryable === true &&
      attempts < MAX_NOTIFICATION_ATTEMPTS;
    const now = Date.now();

    await ctx.db.patch(args.id, {
      status: retry ? "pending" : args.status,
      processingStartedAtMs: null,
      attempts,
      errorMessage: args.errorMessage ?? null,
      scheduledForMs: retry ? now + attempts * 60_000 : existing.scheduledForMs,
      updatedAtMs: now,
    });

    return { success: true, retried: retry, attempts };
  },
});

export const queueEmail = mutation({
  args: {
    userId: nullableStringArg,
    recipientEmail: nullableStringArg,
    subject: v.string(),
    body: v.string(),
    html: nullableStringArg,
    fromEmail: nullableStringArg,
    scheduledForMs: nullableNumberArg,
    data: nullableAnyArg,
  },
  handler: async (ctx, args) => {
    await ctx.runMutation(internal.admin.requireAdminForInternal, {});

    const id = await ctx.db.insert("notificationQueue", {
      userId: args.userId ?? null,
      channel: "email",
      title: args.subject,
      body: args.body,
      status: "pending",
      recipientEmail: args.recipientEmail ?? null,
      tag: null,
      data: {
        ...(args.data ?? {}),
        html: args.html ?? null,
        fromEmail: args.fromEmail ?? null,
      },
      scheduledForMs: args.scheduledForMs ?? null,
      processingStartedAtMs: null,
      attempts: 0,
      errorMessage: null,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });

    return { id, success: true };
  },
});
