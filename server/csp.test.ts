import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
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

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const inlineScriptHashes = (html: string): string[] =>
  [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    (match) => `sha256-${createHash("sha256").update(match[1], "utf8").digest("base64")}`,
  );

const csp = buildCsp({
  convexCloud: "https://decisive-kudu-477.convex.cloud",
  convexSite: "https://decisive-kudu-477.convex.site",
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
    expect(connect).toContain("https://decisive-kudu-477.convex.cloud");
    expect(connect).toContain("wss://decisive-kudu-477.convex.cloud");
    expect(connect).toContain("https://decisive-kudu-477.convex.site");
    expect(directive(csp, "img-src")).toContain(
      "https://decisive-kudu-477.convex.cloud",
    );
  });

  it("authorizes the inline boot script that index.html actually ships", () => {
    const hashes = inlineScriptHashes(readFileSync(join(root, "index.html"), "utf8"));
    expect(hashes.length, "index.html is expected to ship an inline boot script").toBeGreaterThan(0);
    const allowed = directive(csp, "script-src");
    const unlisted = hashes.filter((hash) => !allowed.includes(`'${hash}'`));
    expect(unlisted, `script-src refuses ${unlisted.length} inline script(s) in index.html`).toEqual([]);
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
