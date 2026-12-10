import { v } from "convex/values";

import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { isEmailVerified, requireAuthUserId } from "./lib/auth";

export const PROMO_KEY = "first100-2027";
export const PROMO_LIMIT = 100;
export const FREE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Slow enough that a script cannot clear the list, fast enough that no real
 *  claimant is told to wait who would not have been told by a full list anyway. */
const BURST_GATE_MS = 2_000;

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const looksLikeEmail = (email: string) =>
  email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

const claimReason = v.union(
  v.literal("reserved"),
  v.literal("duplicate"),
  v.literal("full"),
  v.literal("throttled"),
  v.literal("invalid"),
);
const claimResult = v.object({
  ok: v.boolean(),
  seat: v.optional(v.number()),
  reason: claimReason,
});
const redeemResult = v.object({
  ok: v.boolean(),
  reason: v.union(v.literal("redeemed"), v.literal("already"), v.literal("none")),
  creditedUntilMs: v.optional(v.number()),
});
const nullableNumber = v.union(v.number(), v.null());
const seatResult = v.object({
  seat: nullableNumber,
  status: v.union(v.literal("reserved"), v.literal("redeemed"), v.literal("none")),
  creditedUntilMs: nullableNumber,
});

async function readCounter(ctx: QueryCtx | MutationCtx) {
  const rows = await ctx.db
    .query("promoCounters")
    .withIndex("by_key", (q) => q.eq("key", PROMO_KEY))
    .take(2);
  return rows[0] ?? null;
}

/**
 * Seats left, for the public page. Reads one row.
 */
export const seatMap = query({
  args: {},
  returns: v.object({
    seatsTaken: v.number(),
    seatsLeft: v.number(),
    limit: v.number(),
  }),
  handler: async (ctx) => {
    const counter = await readCounter(ctx);
    const seatsTaken = counter?.seatsTaken ?? 0;
    const limit = counter?.limit ?? PROMO_LIMIT;
    return { seatsTaken, seatsLeft: Math.max(0, limit - seatsTaken), limit };
  },
});

/**
 * Reserve a seat for an address. Runs before anyone has an account, so the
 * email is the only handle; `company` is a honeypot no human fills in.
 */
export const claim = mutation({
  args: {
    email: v.string(),
    company: v.optional(v.string()),
  },
  returns: claimResult,
  handler: async (ctx, args) => {
    if (args.company) return { ok: false, reason: "throttled" as const };

    const email = normalizeEmail(args.email);
    if (!looksLikeEmail(email)) return { ok: false, reason: "invalid" as const };

    let counter = await readCounter(ctx);
    if (!counter) {
      await ctx.db.insert("promoCounters", {
        key: PROMO_KEY,
        seatsTaken: 0,
        limit: PROMO_LIMIT,
        updatedAtMs: 0,
      });
      counter = await readCounter(ctx);
    }

    const existing = await ctx.db
      .query("promoClaims")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (existing) return { ok: false, seat: existing.seat, reason: "duplicate" as const };

    if (!counter || counter.seatsTaken >= counter.limit) {
      return { ok: false, reason: "full" as const };
    }

    const now = Date.now();
    if (now - counter.updatedAtMs < BURST_GATE_MS) {
      return { ok: false, reason: "throttled" as const };
    }

    const seat = counter.seatsTaken + 1;
    await ctx.db.insert("promoClaims", {
      email,
      seat,
      createdAtMs: now,
      status: "reserved",
    });
    await ctx.db.patch(counter._id, { seatsTaken: seat, updatedAtMs: now });
    return { ok: true, seat, reason: "reserved" as const };
  },
});

/**
 * The seat belonging to the signed-in account's own verified address.
 */
export const mySeat = query({
  args: {},
  returns: seatResult,
  handler: async (ctx) => {
    const userId = await requireAuthUserId(ctx);
    const user = await ctx.db.get(userId);
    const email = normalizeEmail(user?.email ?? "");
    if (!email) return { seat: null, status: "none" as const, creditedUntilMs: null };

    const claim = await ctx.db
      .query("promoClaims")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (!claim) return { seat: null, status: "none" as const, creditedUntilMs: null };
    return {
      seat: claim.seat,
      status: claim.status,
      creditedUntilMs: claim.creditedUntilMs ?? null,
    };
  },
});

/**
 * Turn a reserved seat into seven days of Pro, counted from today rather than
 * from the launch date so nobody loses the week to a busy fortnight.
 */
export const redeem = mutation({
  args: {},
  returns: redeemResult,
  handler: async (ctx) => {
    const userId = await requireAuthUserId(ctx);
    if (!(await isEmailVerified(ctx, userId))) {
      throw new Error("Verify your email address before claiming the week");
    }

    const spent = await ctx.db
      .query("promoClaims")
      .withIndex("by_redeemer", (q) => q.eq("redeemedUserId", userId))
      .first();
    if (spent) {
      return { ok: false, reason: "already" as const, creditedUntilMs: spent.creditedUntilMs };
    }

    const user = await ctx.db.get(userId);
    const email = normalizeEmail(user?.email ?? "");
    const reserved = email
      ? await ctx.db
          .query("promoClaims")
          .withIndex("by_email", (q) => q.eq("email", email))
          .filter((q) => q.eq(q.field("status"), "reserved"))
          .first()
      : null;
    if (!reserved) return { ok: false, reason: "none" as const };

    const now = Date.now();
    const account = await ctx.db
      .query("proAccounts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    const creditedUntilMs = Math.max(now, account?.expiresAtMs ?? 0) + FREE_WEEK_MS;
    if (account) {
      await ctx.db.patch(account._id, { expiresAtMs: creditedUntilMs, updatedAtMs: now });
    } else {
      await ctx.db.insert("proAccounts", {
        userId,
        expiresAtMs: creditedUntilMs,
        updatedAtMs: now,
      });
    }
    await ctx.db.patch(reserved._id, {
      status: "redeemed",
      redeemedUserId: userId,
      redeemedAtMs: now,
      creditedUntilMs,
    });
    return { ok: true, reason: "redeemed" as const, creditedUntilMs };
  },
});
