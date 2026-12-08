import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { buildCsp } from "./csp.ts";

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((part) => part.startsWith(`${name} `))
    ?.split(" ")
    .slice(1) ?? [];

const csp = buildCsp({
  convexCloud: "https://tangible-cricket-414.eu-west-1.convex.cloud",
  convexSite: "https://tangible-cricket-414.eu-west-1.convex.site",
});

describe("production CSP", () => {
  it("lets Paystack inline checkout load, frame, and call its API", () => {
    expect(directive(csp, "script-src")).toEqual(
      expect.arrayContaining([
        "https://js.paystack.co",
        "https://*.paystack.co",
        "https://*.paystack.com",
      ]),
    );
    expect(directive(csp, "frame-src")).toEqual(
      expect.arrayContaining(["https://*.paystack.co", "https://*.paystack.com"]),
    );
    expect(directive(csp, "connect-src")).toEqual(
      expect.arrayContaining([
        "https://*.paystack.co",
        "https://*.paystack.com",
        "wss://*.paystack.co",
      ]),
    );
  });

  it("keeps every Paystack origin the Vercel deployment already allows", () => {
    const config = JSON.parse(
      readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "vercel.json"), "utf8"),
    ) as { headers?: { headers?: { key: string; value: string }[] }[] };
    const vercelCsp = config.headers
      ?.flatMap((entry) => entry.headers ?? [])
      .find((header) => header.key.toLowerCase() === "content-security-policy")?.value;
    expect(vercelCsp, "vercel.json must publish a CSP to compare against").toBeTruthy();

    for (const name of ["script-src", "connect-src", "frame-src"] as const) {
      const missing = directive(vercelCsp!, name)
        .filter((origin) => origin.includes("paystack"))
        .filter((origin) => !directive(csp, name).includes(origin));
      expect(missing, `${name} is narrower than the Vercel CSP`).toEqual([]);
    }
  });

  it("keeps web-push delivery working", () => {
    expect(directive(csp, "connect-src")).toEqual(
      expect.arrayContaining([
        "https://fcm.googleapis.com",
        "https://updates.push.services.mozilla.com",
        "https://web.push.apple.com",
      ]),
    );
  });

  it("derives the Convex origins from configuration", () => {
    const connect = directive(csp, "connect-src");
    expect(connect).toContain("https://tangible-cricket-414.eu-west-1.convex.cloud");
    expect(connect).toContain("wss://tangible-cricket-414.eu-west-1.convex.cloud");
    expect(connect).toContain("https://tangible-cricket-414.eu-west-1.convex.site");
    expect(directive(csp, "img-src")).toContain(
      "https://tangible-cricket-414.eu-west-1.convex.cloud",
    );
  });

  it("never loads from the frozen self-hosted backend", () => {
    expect(csp).not.toContain("convex.poscalfx.com");
    expect(csp).not.toContain("convex-http.poscalfx.com");
  });

  it("never widens framing or script execution to wildcards", () => {
    expect(csp).toContain("frame-ancestors 'none'");
    expect(directive(csp, "script-src")).not.toContain("*");
    expect(directive(csp, "script-src")).toContain("'self'");
  });
});
