// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const NOW = new Date("2026-12-09T16:00:00Z").getTime();
const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const BURST_MS = 2_000;

type Test = ReturnType<typeof convexTest>;

const seedUser = (t: Test, email: string, verified = true) =>
  t.run((ctx) =>
    ctx.db.insert("users", {
      email,
      ...(verified ? { emailVerificationTime: NOW - DAY } : {}),
    }),
  );

const claim = (t: Test, email: string, company?: string) =>
  t.mutation(api.first100.claim, { email, ...(company ? { company } : {}) });

const seatMap = (t: Test) => t.query(api.first100.seatMap, {});

const proExpiry = (t: Test, userId: string) =>
  t.run(async (ctx) => {
    const rows = await ctx.db.query("proAccounts").collect();
    return rows.find((row) => row.userId === userId)?.expiresAtMs ?? null;
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("reserving a seat", () => {
  it("gives the first clean email seat one", async () => {
    const t = convexTest(schema, modules);

    await expect(claim(t, "  Trader@Example.com ")).resolves.toEqual({
      ok: true,
      seat: 1,
      reason: "reserved",
    });
    await expect(seatMap(t)).resolves.toMatchObject({ seatsTaken: 1, seatsLeft: 99 });
  });

  it("numbers every email its own seat and refuses the hundred and first", async () => {
    const t = convexTest(schema, modules);

    for (let i = 0; i < 100; i += 1) {
      const result = await claim(t, `trader${i}@example.com`);
      expect(result).toMatchObject({ ok: true, seat: i + 1 });
      vi.advanceTimersByTime(BURST_MS);
    }

    await expect(claim(t, "late@example.com")).resolves.toMatchObject({
      ok: false,
      reason: "full",
    });
    await expect(seatMap(t)).resolves.toMatchObject({ seatsTaken: 100, seatsLeft: 0 });
  });

  it("refuses a second seat for the same address without burning one", async () => {
    const t = convexTest(schema, modules);
    await claim(t, "same@example.com");
    vi.advanceTimersByTime(BURST_MS);

    await expect(claim(t, "SAME@Example.com ")).resolves.toMatchObject({
      ok: false,
      seat: 1,
      reason: "duplicate",
    });
    await expect(seatMap(t)).resolves.toMatchObject({ seatsTaken: 1 });
  });

  it("drops honeypot submissions before anything is written", async () => {
    const t = convexTest(schema, modules);

    await expect(claim(t, "bot@example.com", "ACME Holdings")).resolves.toMatchObject({
      ok: false,
      reason: "throttled",
    });
    await expect(seatMap(t)).resolves.toMatchObject({ seatsTaken: 0 });
  });

  it("rejects a malformed address without consuming a seat", async () => {
    const t = convexTest(schema, modules);

    await expect(claim(t, "not-an-email")).resolves.toMatchObject({
      ok: false,
      reason: "invalid",
    });
    await expect(claim(t, "")).resolves.toMatchObject({ ok: false, reason: "invalid" });
    await expect(seatMap(t)).resolves.toMatchObject({ seatsTaken: 0 });
  });

  it("holds a burst gate so a script cannot take the whole list", async () => {
    const t = convexTest(schema, modules);
    await claim(t, "first@example.com");

    vi.advanceTimersByTime(BURST_MS - 500);
    await expect(claim(t, "second@example.com")).resolves.toMatchObject({
      ok: false,
      reason: "throttled",
    });
    await expect(seatMap(t)).resolves.toMatchObject({ seatsTaken: 1 });

    vi.advanceTimersByTime(BURST_MS);
    await expect(claim(t, "second@example.com")).resolves.toMatchObject({
      ok: true,
      seat: 2,
    });
  });
});

describe("redeeming the free week", () => {
  const reserveAndJoin = async (t: Test, email: string) => {
    await claim(t, email);
    const userId = await seedUser(t, email);
    return { userId, user: t.withIdentity({ subject: `${userId}|session` }) };
  };

  it("banks seven days from the day it is redeemed", async () => {
    const t = convexTest(schema, modules);
    const { user } = await reserveAndJoin(t, "holder@example.com");

    await expect(user.mutation(api.first100.redeem, {})).resolves.toMatchObject({
      ok: true,
      reason: "redeemed",
      creditedUntilMs: NOW + WEEK,
    });
    const proAccounts = await t.run((ctx) => ctx.db.query("proAccounts").collect());
    expect(proAccounts).toHaveLength(1);
    expect(proAccounts[0].expiresAtMs).toBe(NOW + WEEK);
  });

  it("stacks the week onto time that has not run out yet", async () => {
    const t = convexTest(schema, modules);
    const { user, userId } = await reserveAndJoin(t, "payer@example.com");
    await t.run((ctx) =>
      ctx.db.insert("proAccounts", {
        userId,
        expiresAtMs: NOW + 30 * DAY,
        updatedAtMs: NOW,
      }),
    );

    await user.mutation(api.first100.redeem, {});
    expect(await proExpiry(t, userId)).toBe(NOW + 30 * DAY + WEEK);
  });

  it("grants the week once per account", async () => {
    const t = convexTest(schema, modules);
    const { user } = await reserveAndJoin(t, "twice@example.com");
    await user.mutation(api.first100.redeem, {});

    await expect(user.mutation(api.first100.redeem, {})).resolves.toMatchObject({
      ok: false,
      reason: "already",
    });
    const proAccounts = await t.run((ctx) => ctx.db.query("proAccounts").collect());
    expect(proAccounts[0].expiresAtMs).toBe(NOW + WEEK);
  });

  it("grants nothing when no seat matches the signed-in address", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, "stranger@example.com");
    const user = t.withIdentity({ subject: `${userId}|session` });

    await expect(user.mutation(api.first100.redeem, {})).resolves.toMatchObject({
      ok: false,
      reason: "none",
    });
    await expect(proExpiry(t, userId)).resolves.toBeNull();
    const proAccounts = await t.run((ctx) => ctx.db.query("proAccounts").collect());
    expect(proAccounts).toHaveLength(0);
  });

  it("refuses a seat held by an address the account has not verified", async () => {
    const t = convexTest(schema, modules);
    await claim(t, "loose@example.com");
    const userId = await seedUser(t, "loose@example.com", false);

    await expect(
      t.withIdentity({ subject: `${userId}|session` }).mutation(api.first100.redeem, {}),
    ).rejects.toThrow();
  });

  it("reports the seat to the signed-in holder and nobody else", async () => {
    const t = convexTest(schema, modules);
    const { user } = await reserveAndJoin(t, "peek@example.com");

    await expect(user.query(api.first100.mySeat, {})).resolves.toMatchObject({
      seat: 1,
      status: "reserved",
    });
    await expect(t.query(api.first100.mySeat, {})).rejects.toThrow();
  });

  it("shows a redeemed seat as used so it cannot be spent twice", async () => {
    const t = convexTest(schema, modules);
    const { user } = await reserveAndJoin(t, "spent@example.com");
    await user.mutation(api.first100.redeem, {});

    await expect(user.query(api.first100.mySeat, {})).resolves.toMatchObject({
      seat: 1,
      status: "redeemed",
      creditedUntilMs: NOW + WEEK,
    });
  });
});
