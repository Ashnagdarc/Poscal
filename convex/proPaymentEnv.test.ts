import { describe, expect, it, vi } from "vitest";
import {
  paystackKeyFor,
  paymentEnvFromEnv,
  paymentEnvStatus,
  renewalMode,
  resolvePaymentMode,
  isProductionOrigin,
} from "./proPaymentEnv";

const live = "sk_live_real";
const test = "sk_test_real";
const cfg = {
  ceiling: "live",
  liveKey: live,
  testKey: test,
  liveApproved: false,
};

describe("resolvePaymentMode", () => {
  it("runs in test mode on production until an admin approves live", () => {
    expect(resolvePaymentMode(cfg)).toBe("test");
  });

  it("switches to live only when the admin approval and the ceiling agree", () => {
    expect(resolvePaymentMode({ ...cfg, liveApproved: true })).toBe("live");
  });

  it("treats PRO_PAYMENT_MODE as a ceiling an admin cannot override", () => {
    expect(
      resolvePaymentMode({ ...cfg, ceiling: "test", liveApproved: true }),
    ).toBe("test");
  });

  it("refuses to run when the ceiling is missing or unknown", () => {
    expect(resolvePaymentMode({ ...cfg, ceiling: undefined })).toBeNull();
    expect(resolvePaymentMode({ ...cfg, ceiling: "sandbox" })).toBeNull();
  });

  it("fails closed instead of falling back to the other integration", () => {
    expect(resolvePaymentMode({ ...cfg, testKey: undefined })).toBeNull();
    expect(
      resolvePaymentMode({ ...cfg, liveApproved: true, liveKey: undefined }),
    ).toBeNull();
  });

  it("refuses a key that belongs to the other integration", () => {
    expect(resolvePaymentMode({ ...cfg, testKey: live })).toBeNull();
    expect(
      resolvePaymentMode({ ...cfg, liveApproved: true, liveKey: test }),
    ).toBeNull();
  });
});

describe("paymentEnvStatus", () => {
  it("reports which half of the configuration is missing, without key material", () => {
    const status = paymentEnvStatus({
      ceiling: "live",
      liveKey: live,
      testKey: undefined,
      liveApproved: false,
    });
    expect(status).toEqual({
      mode: null,
      ceiling: "live",
      liveApproved: false,
      liveKeyPresent: true,
      testKeyPresent: false,
      reason: "key-missing",
    });
    expect(JSON.stringify(status)).not.toContain("sk_");
  });

  it("names a prefix mismatch distinctly from an absent key", () => {
    expect(paymentEnvStatus({ ...cfg, testKey: live }).reason).toBe(
      "key-mismatch",
    );
  });
});

describe("paystackKeyFor", () => {
  it("returns the key of the requested integration regardless of approval", () => {
    expect(paystackKeyFor(cfg, "test")).toBe(test);
    expect(paystackKeyFor(cfg, "live")).toBe(live);
  });

  it("never hands out a key whose prefix contradicts the mode", () => {
    expect(() => paystackKeyFor({ ...cfg, testKey: live }, "test")).toThrow(
      "Paystack key does not match the payment environment",
    );
    expect(() =>
      paystackKeyFor({ ...cfg, liveKey: undefined }, "live"),
    ).toThrow("Payment environment is unavailable");
  });
});

describe("renewalMode", () => {
  it("keeps a saved card on the integration that took the money", () => {
    expect(renewalMode({ ...cfg, liveApproved: false }, "live")).toBe("live");
    expect(renewalMode({ ...cfg, ceiling: "test" }, "test")).toBe("test");
  });

  it("falls back to the checkout mode when no mandate integration is stored", () => {
    expect(renewalMode(cfg, undefined)).toBe("test");
    expect(renewalMode({ ...cfg, liveApproved: true }, undefined)).toBe("live");
  });

  it("refuses a live renewal once the deployment ceiling excludes live", () => {
    expect(renewalMode({ ...cfg, ceiling: "test" }, "live")).toBeNull();
  });

  it("skips a renewal whose integration has no key instead of using the other one", () => {
    expect(renewalMode({ ...cfg, liveKey: undefined }, "live")).toBeNull();
    expect(renewalMode({ ...cfg, testKey: undefined }, "test")).toBeNull();
  });

  it("throws rather than charging a key that contradicts its integration", () => {
    expect(() => renewalMode({ ...cfg, liveKey: test }, "live")).toThrow(
      "Paystack key does not match the payment environment",
    );
  });
});

describe("paymentEnvFromEnv", () => {
  it("maps the deployed variable names onto the two integrations", () => {
    vi.stubEnv("PRO_PAYMENT_MODE", "live");
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_env");
    vi.stubEnv("PAYSTACK_SECRET_KEY_TEST", "sk_test_env");
    expect(resolvePaymentMode(paymentEnvFromEnv(false))).toBe("test");
    expect(resolvePaymentMode(paymentEnvFromEnv(true))).toBe("live");
    vi.unstubAllEnvs();
  });
});

describe("isProductionOrigin", () => {
  it("names only the public Poscal hosts", () => {
    expect(isProductionOrigin("https://poscalfx.com")).toBe(true);
    expect(isProductionOrigin("https://www.poscalfx.com")).toBe(true);
  });

  it("treats a preview or missing origin as somewhere test money is allowed", () => {
    expect(isProductionOrigin("https://poscal-preview.vercel.app")).toBe(false);
    expect(isProductionOrigin("")).toBe(false);
    expect(isProductionOrigin(undefined)).toBe(false);
  });
});
