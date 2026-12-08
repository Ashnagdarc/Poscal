import { describe, expect, it } from "vitest";
import { isVercelAnalyticsHost } from "./analyticsSurface";

describe("isVercelAnalyticsHost", () => {
  it("authorizes Vercel-served hosts, where /_vercel/insights exists", () => {
    expect(isVercelAnalyticsHost("poscal-preview.vercel.app")).toBe(true);
    expect(isVercelAnalyticsHost("git-codex-fix-abc123.vercel.app")).toBe(true);
  });

  it("refuses the Openship surface, where the same request answers HTML", () => {
    expect(isVercelAnalyticsHost("poscalfx.com")).toBe(false);
    expect(isVercelAnalyticsHost("www.poscalfx.com")).toBe(false);
    expect(isVercelAnalyticsHost("localhost")).toBe(false);
    expect(isVercelAnalyticsHost("127.0.0.1")).toBe(false);
    expect(isVercelAnalyticsHost("")).toBe(false);
  });

  it("refuses hosts that merely end in the Vercel domain", () => {
    expect(isVercelAnalyticsHost("poscalfx.com.vercel.app.evil.test")).toBe(false);
    expect(isVercelAnalyticsHost("evil-vercel.app")).toBe(false);
  });
});
