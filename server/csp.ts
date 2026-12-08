const PAYSTACK_HOSTED_ORIGINS = [
  "https://*.paystack.co",
  "https://*.paystack.com",
] as const;

const PAYSTACK_SCRIPT_ORIGINS = ["https://js.paystack.co", ...PAYSTACK_HOSTED_ORIGINS] as const;

// Mirrors the paystack allowance in vercel.json so the inline checkout cannot be
// silently blocked on one host while working on the other.
const PAYSTACK_CONNECT_ORIGINS = [...PAYSTACK_HOSTED_ORIGINS, "wss://*.paystack.co"] as const;

export type CspInput = {
  convexCloud: string;
  convexSite: string;
};

export function buildCsp({ convexCloud, convexSite }: CspInput): string {
  const convexWs = convexCloud.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
  return [
    "default-src 'self'",
    [
      "script-src 'self'",
      // Authorizes the pre-paint theme/font script in index.html; csp.test.ts recomputes
      // this digest from that file, so editing the script has to update this line.
      "'sha256-s15BMJx8hwek+Sf7OtTC85UVwWCHV6Y4Awv8R9rrNok='",
      "https://www.googletagmanager.com",
      "https://storage.googleapis.com",
      ...PAYSTACK_SCRIPT_ORIGINS,
    ].join(" "),
    [
      `connect-src 'self' ${convexCloud} ${convexWs} ${convexSite}`,
      "https://api.frankfurter.dev",
      "https://open.er-api.com",
      "https://www.google-analytics.com",
      "https://analytics.google.com",
      "https://*.r2.cloudflarestorage.com",
      "https://fcm.googleapis.com",
      "https://*.googleapis.com",
      "https://updates.push.services.mozilla.com",
      "https://*.push.apple.com",
      "https://web.push.apple.com",
      ...PAYSTACK_CONNECT_ORIGINS,
    ].join(" "),
    // The cutover back-fill repointed every stored file URL, so the frozen
    // self-hosted backend has nothing left for a browser to load.
    [
      `img-src 'self' data: blob: ${convexCloud}`,
      "https://www.googletagmanager.com",
      "https://www.google-analytics.com",
      "https://*.r2.cloudflarestorage.com",
    ].join(" "),
    `frame-src 'self' ${PAYSTACK_HOSTED_ORIGINS.join(" ")}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "frame-ancestors 'none'",
  ].join("; ");
}
