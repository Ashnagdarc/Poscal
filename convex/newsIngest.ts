"use node";

import { createHash } from "node:crypto";

import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import {
  detailLinkKey,
  easternDateKey,
  indexFfDetailLinks,
  parseFfDetailLinks,
} from "./lib/ffCalendarFeed";

const MIN_INTERVAL_MS = 10 * 60 * 1000; // the cron owns the schedule; a visit cannot outrun it
const INGEST_LEASE_MS = 2 * 60 * 1000;
// Fair Economy only publishes this week. lastweek/nextweek return 404.
// Each run upserts by externalId, so earlier weeks already stored are kept.
const FEEDS = [
  "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
] as const;
const DETAIL_FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.xml";

type FfEconomicEvent = {
  title?: string;
  country?: string;
  date?: string;
  impact?: string;
  forecast?: string;
  previous?: string;
  actual?: string;
};

const toDisplay = (value: string | null | undefined) => {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const normalizeImpact = (raw?: string) => {
  const value = (raw ?? "low").toLowerCase();
  if (value === "high") return "high";
  if (value === "medium") return "medium";
  if (value === "holiday") return "holiday";
  return "low";
};

const parseScheduledAtMs = (raw?: string) => {
  if (!raw) return Date.now();
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : Date.now();
};

const hashExternalId = (country: string, event: string, date: string) => {
  const input = `${country}|${event}|${date}`;
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return `ff-${Math.abs(hash)}`;
};

async function fetchFeedText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "user-agent": "PoscalCalendarBot/1.0",
    },
  });
  if (!response.ok) {
    throw new Error(`Calendar feed HTTP ${response.status}`);
  }
  return await response.text();
}

const parseFeed = (raw: string): FfEconomicEvent[] => {
  const json = JSON.parse(raw) as unknown;
  return Array.isArray(json) ? (json as FfEconomicEvent[]) : [];
};

async function fetchDetailText(): Promise<string> {
  const response = await fetch(DETAIL_FEED, {
    headers: {
      accept: "application/xml,text/xml",
      "user-agent": "PoscalCalendarBot/1.0",
    },
  });
  if (!response.ok) {
    throw new Error(`Calendar detail feed HTTP ${response.status}`);
  }
  const bytes = await response.arrayBuffer();
  return new TextDecoder("windows-1252").decode(bytes);
}

const digestFeed = (feedText: string, detailText: string | null) =>
  createHash("sha256").update(`${feedText}\n${detailText ?? ""}`).digest("hex");

export const runIngest = internalAction({
  args: {
    force: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<{
    ok: true;
    skipped: boolean;
    reason?: string;
    lastIngestAtMs?: number | null;
    eventCount?: number;
    insertedCount?: number;
    /** True when both feed bodies matched the last pass that wrote them. */
    unchanged?: boolean;
  }> => {
    const ingestToken = crypto.randomUUID();
    const claim = await ctx.runMutation(internal.news.claimIngest, {
      minIntervalMs: MIN_INTERVAL_MS,
      leaseMs: INGEST_LEASE_MS,
      token: ingestToken,
      force: args.force ?? false,
    });

    if (!claim.acquired) {
      return {
        ok: true,
        skipped: true,
        reason: claim.reason ?? "in_progress",
        lastIngestAtMs: claim.lastIngestAtMs ?? null,
      };
    }

    try {
      await ctx.runMutation(internal.news.syncFxFromPriceSnapshots, {});

      const [feedTexts, detailText] = await Promise.all([
        Promise.all(FEEDS.map((url) => fetchFeedText(url))),
        fetchDetailText().catch(() => null),
      ]);
      const feedText = feedTexts.join("\n");

      // The week feed only moves when a print lands or a forecast is revised. Once
      // both bodies match the last pass that wrote them there is nothing to compare
      // the stored rows against, and those per-event lookups are the whole cost of a
      // pass. A missing detail body refuses the short-circuit rather than banking
      // links that were never read.
      const digest = digestFeed(feedText, detailText);
      if (detailText !== null && claim.lastFeedDigest === digest) {
        await ctx.runMutation(internal.news.finishIngest, {
          token: ingestToken,
          lastIngestAtMs: Date.now(),
          lastError: null,
          feedChanged: false,
        });
        return {
          ok: true,
          skipped: false,
          unchanged: true,
          eventCount: claim.lastNewsCount ?? 0,
        };
      }

      const feed = parseFeed(feedText);
      const detailLinks =
        detailText === null
          ? new Map<string, string>()
          : indexFfDetailLinks(parseFfDetailLinks(detailText));

      const events = feed
        .filter((item) => item.title && item.date)
        .map((item) => {
          const country = (item.country ?? "XX").toUpperCase();
          const event = item.title!;
          const date = item.date!;
          const scheduledAtMs = parseScheduledAtMs(date);
          const detailUrl =
            detailLinks.get(detailLinkKey(country, event, easternDateKey(scheduledAtMs))) ?? null;
          return {
            externalId: hashExternalId(country, event, date),
            country,
            event,
            impact: normalizeImpact(item.impact),
            scheduledAtMs,
            actual: toDisplay(item.actual),
            estimate: toDisplay(item.forecast),
            previous: toDisplay(item.previous),
            unit: null as string | null,
            detailUrl,
          };
        });

      // De-dupe by externalId within this batch.
      const unique = new Map<string, (typeof events)[number]>();
      for (const item of events) {
        unique.set(item.externalId, item);
      }
      const deduped = Array.from(unique.values());

      const upserted = await ctx.runMutation(internal.news.upsertEventsBatch, {
        events: deduped,
      });

      // Subscriber walks belong to the once-a-minute calendar tick, not here: an
      // ingest that walked every device for every release in the feed week was the
      // dominant database I/O cost on the free plan.
      await ctx.runMutation(internal.news.finishIngest, {
        token: ingestToken,
        lastIngestAtMs: Date.now(),
        lastNewsCount: deduped.length,
        lastError: null,
        lastFeedDigest: digest,
        feedChanged: true,
      });

      return {
        ok: true,
        skipped: false,
        eventCount: deduped.length,
        insertedCount: upserted.insertedCount,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown ingest error";
      await ctx.runMutation(internal.news.finishIngest, {
        token: ingestToken,
        lastIngestAtMs: undefined,
        lastNewsCount: undefined,
        lastError: message,
      });
      throw error;
    }
  },
});
