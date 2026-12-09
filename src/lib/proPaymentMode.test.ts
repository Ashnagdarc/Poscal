import { describe, expect, it } from "vitest";
import {
  launchBlocker,
  liveApprovalBlocker,
  paymentModeNotice,
  type GatewayState,
} from "./proPaymentMode";

const base: GatewayState = {
  mode: "test",
  ceiling: "live",
  liveApproved: false,
  liveKeyPresent: true,
  testKeyPresent: true,
  originConfigured: true,
  productionOrigin: true,
  reason: "ok",
};

describe("paymentModeNotice", () => {
  it("says the test integration is live until an admin approves otherwise", () => {
    expect(paymentModeNotice(base)).toContain("test integration");
    expect(paymentModeNotice(base)).toContain("Approve live");
  });

  it("states plainly when real cards are being charged", () => {
    expect(
      paymentModeNotice({ ...base, mode: "live", liveApproved: true }),
    ).toContain("real cards");
  });

  it("does not offer live approval when the deployment ceiling excludes it", () => {
    expect(paymentModeNotice({ ...base, ceiling: "test" })).not.toContain(
      "Approve live",
    );
  });

  it("points at the missing key instead of blaming the approval", () => {
    expect(
      paymentModeNotice({
        ...base,
        mode: null,
        testKeyPresent: false,
        reason: "key-missing",
      }),
    ).toContain("PAYSTACK_SECRET_KEY_TEST");
    expect(
      paymentModeNotice({
        ...base,
        mode: null,
        liveApproved: true,
        liveKeyPresent: false,
        reason: "key-missing",
      }),
    ).toContain("PAYSTACK_SECRET_KEY");
  });

  it("names a key sitting in the wrong slot", () => {
    expect(
      paymentModeNotice({ ...base, mode: null, reason: "key-mismatch" }),
    ).toContain("does not match");
  });

  it("asks for the app origin when the deployment never had one", () => {
    expect(
      paymentModeNotice({ ...base, mode: null, originConfigured: false }),
    ).toContain("PRO_APP_ORIGIN");
  });
});

describe("liveApprovalBlocker", () => {
  it("is silent once the live integration is wired and allowed", () => {
    expect(liveApprovalBlocker(base)).toBeNull();
  });

  it("names the deployment ceiling before the key", () => {
    expect(liveApprovalBlocker({ ...base, ceiling: "test" })).toContain(
      "PRO_PAYMENT_MODE",
    );
  });

  it("asks for a live key when the slot is empty", () => {
    expect(liveApprovalBlocker({ ...base, liveKeyPresent: false })).toContain(
      "Add the live Paystack key",
    );
  });

  it("names a key that belongs to the other integration", () => {
    expect(liveApprovalBlocker({ ...base, reason: "key-mismatch" })).toContain(
      "sk_live_",
    );
  });
});

describe("launchBlocker", () => {
  it("stops the public site from ending beta on test money", () => {
    expect(launchBlocker(base)).toContain("test integration");
  });

  it("says nothing once the live integration is approved", () => {
    expect(
      launchBlocker({ ...base, mode: "live", liveApproved: true }),
    ).toBeNull();
  });

  it("lets a preview deployment launch on its test integration", () => {
    expect(launchBlocker({ ...base, productionOrigin: false })).toBeNull();
  });

  it("does not blame the launch when no integration is configured at all", () => {
    expect(
      launchBlocker({ ...base, mode: null, reason: "key-missing" }),
    ).toBeNull();
  });
});
