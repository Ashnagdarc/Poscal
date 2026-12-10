import type { PaymentEnvStatus } from "../../convex/proPaymentEnv";

/** Mirrors the `gateway` field of `proBilling.adminOverview`. */
export type GatewayState = PaymentEnvStatus & {
  originConfigured: boolean;
  productionOrigin: boolean;
};

/**
 * Ending beta on the public site while checkout quotes the test integration
 * would sell a real subscription for test money, so the button says why it waits.
 */
export function launchBlocker(gateway: GatewayState): string | null {
  if (gateway.productionOrigin && gateway.mode === "test")
    return "Checkout still uses the test integration. Approve live charges before ending beta.";
  return null;
}

/**
 * Approving live only takes effect while the deployment ceiling allows the live
 * integration and a key actually sits in its slot; otherwise the switch is a lie.
 */
export function liveApprovalBlocker(gateway: GatewayState): string | null {
  if (gateway.ceiling !== "live")
    return "Set PRO_PAYMENT_MODE to live in the Convex environment first — it is the ceiling this switch works within.";
  if (gateway.reason === "key-mismatch")
    return "PAYSTACK_SECRET_KEY must start with sk_live_. A test key belongs in PAYSTACK_SECRET_KEY_TEST.";
  if (!gateway.liveKeyPresent)
    return "Add the live Paystack key to PAYSTACK_SECRET_KEY first.";
  return null;
}

export function paymentModeNotice(gateway: GatewayState): string {
  if (!gateway.originConfigured)
    return "PRO_APP_ORIGIN must be an https origin before checkout can run.";
  if (gateway.mode === null) {
    if (gateway.reason === "ceiling")
      return "Set PRO_PAYMENT_MODE in the Convex environment to enable payments.";
    if (gateway.reason === "key-mismatch")
      return "A Paystack key does not match its integration slot. Check PAYSTACK_SECRET_KEY and PAYSTACK_SECRET_KEY_TEST.";
    return gateway.liveApproved
      ? "Approval is recorded, but no live key is configured. Add the sk_live_ key to PAYSTACK_SECRET_KEY."
      : "Checkout is switched off until a test key is added to PAYSTACK_SECRET_KEY_TEST.";
  }
  if (gateway.mode === "live")
    return "Checkout charges real cards on the live Paystack integration.";
  return gateway.ceiling === "live"
    ? "Checkout runs on the Paystack test integration. Approve live to charge real cards."
    : "Checkout runs on the Paystack test integration. This deployment has the live integration switched off.";
}
