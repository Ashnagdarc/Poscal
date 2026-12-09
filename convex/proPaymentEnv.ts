export type PaymentMode = "test" | "live";

export type PaymentEnvConfig = {
  /** PRO_PAYMENT_MODE: the most privileged integration the deployment may use. */
  ceiling?: string;
  /** PAYSTACK_SECRET_KEY: the live (sk_live_) integration. */
  liveKey?: string;
  /** PAYSTACK_SECRET_KEY_TEST: the test (sk_test_) integration. */
  testKey?: string;
  /** Admin approval held in appSettings; the ceiling alone never enables live charges. */
  liveApproved: boolean;
};

export type PaymentEnvStatus = {
  mode: PaymentMode | null;
  ceiling: string;
  liveApproved: boolean;
  liveKeyPresent: boolean;
  testKeyPresent: boolean;
  reason: "ok" | "ceiling" | "key-missing" | "key-mismatch";
};

const prefixFor = (mode: PaymentMode) =>
  mode === "live" ? "sk_live_" : "sk_test_";

const keyOf = (cfg: PaymentEnvConfig, mode: PaymentMode) =>
  (mode === "live" ? cfg.liveKey : cfg.testKey) ?? "";

export function paymentEnvFromEnv(liveApproved: boolean): PaymentEnvConfig {
  return {
    ceiling: process.env.PRO_PAYMENT_MODE,
    liveKey: process.env.PAYSTACK_SECRET_KEY,
    testKey: process.env.PAYSTACK_SECRET_KEY_TEST,
    liveApproved,
  };
}

/**
 * The public site is the only origin where a test charge would hand out a real
 * subscription, so it is the only one that demands the live integration.
 */
export function isProductionOrigin(origin: string | undefined): boolean {
  return (
    origin === "https://poscalfx.com" || origin === "https://www.poscalfx.com"
  );
}

export function paymentEnvStatus(cfg: PaymentEnvConfig): PaymentEnvStatus {
  const ceiling = cfg.ceiling ?? "";
  const base = {
    ceiling,
    liveApproved: cfg.liveApproved === true,
    liveKeyPresent: !!cfg.liveKey,
    testKeyPresent: !!cfg.testKey,
  };
  if (ceiling !== "live" && ceiling !== "test")
    return { ...base, mode: null, reason: "ceiling" };
  // Test is the default even on the production origin; live needs the admin row.
  const requested: PaymentMode =
    ceiling === "live" && cfg.liveApproved ? "live" : "test";
  const key = keyOf(cfg, requested);
  if (!key) return { ...base, mode: null, reason: "key-missing" };
  if (!key.startsWith(prefixFor(requested)))
    return { ...base, mode: null, reason: "key-mismatch" };
  return { ...base, mode: requested, reason: "ok" };
}

export function resolvePaymentMode(cfg: PaymentEnvConfig): PaymentMode | null {
  return paymentEnvStatus(cfg).mode;
}

/**
 * A stored card belongs to the integration that took the first payment, so a
 * renewal follows that mandate rather than the current checkout mode. The ceiling
 * still limits which integration may move money; the admin approval only governs
 * new live purchases, since the customer already consented to this charge.
 */
export function renewalMode(
  cfg: PaymentEnvConfig,
  mandateMode?: PaymentMode,
): PaymentMode | null {
  if (mandateMode !== "live" && mandateMode !== "test")
    return paymentEnvStatus(cfg).mode;
  const ceiling = cfg.ceiling;
  if (mandateMode === "live" && ceiling !== "live") return null;
  if (!keyOf(cfg, mandateMode)) return null;
  return paystackKeyFor(cfg, mandateMode) ? mandateMode : null;
}

/**
 * An order keeps the integration it was created on, so verification, refunds and
 * renewals must be able to select the other key after an approval flip.
 */
export function paystackKeyFor(
  cfg: PaymentEnvConfig,
  mode: PaymentMode,
): string {
  const key = keyOf(cfg, mode);
  if (!key) throw new Error("Payment environment is unavailable");
  if (!key.startsWith(prefixFor(mode)))
    throw new Error("Paystack key does not match the payment environment");
  return key;
}
