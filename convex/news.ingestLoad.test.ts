// @vitest-environment edge-runtime
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const MINUTE = 60 * 1000;

type TestCtx = TestConvex<typeof schema>;

type FeedRow = {
  title: string;
  country: string;
  date: string;
  impact: string;
  forecast: string;
  previous: string;
  actual?: string;
};

const release = (overrides: Partial<FeedRow> = {}): FeedRow => ({
  title: "Non-Farm Payrolls",
  country: "USD",
  date: "2026-12-04T14:30:00-05:00",
  impact: "High",
  forecast: "180K",
  previous: "119K",
  ...overrides,
});

const stubFeed = (rows: FeedRow[], xml = "<ff_calendar/>") => {
  const impl = vi.fn(async (input: unknown) => {
    const url = String(typeof input === "string" ? input : new URL(String(input)));
    if (url.endsWith(".xml")) {
      const bytes = new TextEncoder().encode(xml);
      return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer };
    }
    const body = JSON.stringify(rows);
    return { ok: true, status: 200, text: async () => body };
  });
  vi.stubGlobal("fetch", impl);
  return impl;
};

const stubOfflineFeed = () => {
  const impl = vi.fn(async () => ({ ok: false, status: 503, json: async () => [] }));
  vi.stubGlobal("fetch", impl);
  return impl;
};

const readIngestState = async (t: TestCtx) =>
  t.query(async (ctx) => {
    const row = await ctx.db
      .query("newsIngestState")
      .withIndex("by_key", (q) => q.eq("key", "primary"))
      .unique();
    return (row ?? null) as Record<string, unknown> | null;
  });

const readEvents = async (t: TestCtx) =>
  t.query(async (ctx) => {
    const rows = await ctx.db.query("economicEvents").collect();
    return rows.map((row) => ({
      externalId: (row as any).externalId as string,
      actual: ((row as any).actual ?? null) as string | null,
      ingestedAtMs: (row as any).ingestedAtMs as number,
    }));
  });

describe("economic calendar ingest load shedding", () => {
  beforeEach(() => {
    stubFeed([release()]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("leaves the feed alone for a client pull inside the cron cadence", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.news.markIngestState, {
      lastIngestAtMs: Date.now() - 5 * MINUTE,
      lastNewsCount: 1,
      lastError: null,
    });
    const feed = stubFeed([release()]);

    const result = await t.action(internal.newsIngest.runIngest, { force: false });

    expect(result).toMatchObject({ ok: true, skipped: true, reason: "min_interval" });
    expect(feed).not.toHaveBeenCalled();
  });

  it("banks a feed digest once a pass has written the feed", async () => {
    const t = convexTest(schema, modules);

    await t.action(internal.newsIngest.runIngest, { force: true });

    const state = await readIngestState(t);
    expect(typeof state?.lastFeedDigest).toBe("string");
    expect(state?.changedFeedPasses).toBe(1);
    expect(state?.unchangedFeedPasses).toBe(0);
  });

  it("rewrites nothing when the feed comes back byte-identical", async () => {
    const t = convexTest(schema, modules);

    await t.action(internal.newsIngest.runIngest, { force: true });
    const first = await readEvents(t);
    expect(first).toHaveLength(1);

    stubFeed([release()]);
    await t.action(internal.newsIngest.runIngest, { force: true });

    const after = await readEvents(t);
    expect(after.map((row) => row.ingestedAtMs)).toEqual(first.map((row) => row.ingestedAtMs));
    const state = await readIngestState(t);
    expect(state?.unchangedFeedPasses).toBe(1);
    expect(state?.changedFeedPasses).toBe(1);
  });

  it("writes again the moment the feed reports a new figure", async () => {
    const t = convexTest(schema, modules);

    await t.action(internal.newsIngest.runIngest, { force: true });
    stubFeed([release({ actual: "4.3%" })]);
    await t.action(internal.newsIngest.runIngest, { force: true });

    const [row] = await readEvents(t);
    expect(row.actual).toBe("4.3%");
    const state = await readIngestState(t);
    expect(state?.unchangedFeedPasses).toBe(0);
    expect(state?.changedFeedPasses).toBe(2);
  });

  it("keeps a failed pass from banking a digest that would mask the gap", async () => {
    const t = convexTest(schema, modules);
    stubOfflineFeed();

    await expect(t.action(internal.newsIngest.runIngest, { force: true })).rejects.toThrow();
    expect((await readIngestState(t))?.lastFeedDigest ?? null).toBeNull();

    stubFeed([release()]);
    await expect(t.action(internal.newsIngest.runIngest, { force: true })).resolves.toMatchObject({
      skipped: false,
    });
    expect(await readEvents(t)).toHaveLength(1);
  });

  it("counts changed and unchanged feed passes on the public ingest state", async () => {
    const t = convexTest(schema, modules);

    const before = await t.query(api.news.getIngestState, {});
    expect(before).toMatchObject({ changedFeedPasses: 0, unchangedFeedPasses: 0 });

    await t.action(internal.newsIngest.runIngest, { force: true });
    stubFeed([release()]);
    await t.action(internal.newsIngest.runIngest, { force: true });

    expect(await t.query(api.news.getIngestState, {})).toMatchObject({
      changedFeedPasses: 1,
      unchangedFeedPasses: 1,
    });
  });
});
