// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { PRO_LOCK_KEY } from "../shared/proPolicy";

const modules = import.meta.glob("./**/*.ts");

const setup = async (options: {
  lockEnabled?: boolean;
  expiresAtMs?: number | null;
}) => {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) =>
    ctx.db.insert("users", {
      email: "trader@example.com",
      emailVerificationTime: Date.now(),
    }),
  );
  const user = t.withIdentity({ subject: `${userId}|session` });
  if (options.lockEnabled !== false) {
    await t.run((ctx) =>
      ctx.db.insert("appSettings", {
        key: PRO_LOCK_KEY,
        valueBoolean: true,
        updatedAtMs: Date.now(),
      }),
    );
  }
  if (options.expiresAtMs !== null && options.expiresAtMs !== undefined) {
    await t.run((ctx) =>
      ctx.db.insert("proAccounts", {
        userId,
        expiresAtMs: options.expiresAtMs as number,
        updatedAtMs: Date.now(),
      }),
    );
  }
  return { t, user, userId };
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("viewer entitlement", () => {
  it("reports a paid subscriber who has no journals", async () => {
    const expiresAtMs = Date.now() + 60_000;
    const { user } = await setup({ expiresAtMs });

    expect(await user.query(api.users.viewer, {})).toMatchObject({
      paymentStatus: "paid",
      subscriptionTier: "pro",
      subscriptionExpiresAtMs: expiresAtMs,
    });
  });

  it("reports free once the stored grant has expired", async () => {
    const expiresAtMs = Date.now() - 1_000;
    const { user } = await setup({ expiresAtMs });

    expect(await user.query(api.users.viewer, {})).toMatchObject({
      paymentStatus: "free",
      subscriptionTier: "free",
      subscriptionExpiresAtMs: expiresAtMs,
    });
  });

  it("still reports free during open beta, where access comes from the beta flag", async () => {
    const { user } = await setup({ lockEnabled: false });
    const access = await user.query(api.proBilling.entitlements, {});
    const viewer = await user.query(api.users.viewer, {});

    expect(access).toMatchObject({ beta: true, pro: true, paid: false });
    expect(viewer).toMatchObject({
      paymentStatus: "free",
      subscriptionTier: "free",
      subscriptionExpiresAtMs: null,
    });
  });

  it("keeps viewerProfile reporting the same entitlement without journals", async () => {
    const expiresAtMs = Date.now() + 60_000;
    const { user } = await setup({ expiresAtMs });
    const profile = await user.query(api.users.viewerProfile, {});

    expect(profile).toMatchObject({
      payment_status: "paid",
      subscription_tier: "pro",
      subscription_expires_at: expiresAtMs,
    });
  });
});
