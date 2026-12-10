import { describe, expect, it } from "vitest";

import {
  CALENDAR_ALERT_GRACE_MS,
  CALENDAR_ALERT_LEAD_MS,
  NOTIFICATION_BATCH_LIMIT,
  SUBSCRIBER_ALERT_PAGE_SIZE,
  classifyPushFailure,
  isDuePending,
  planCalendarAlert,
  selectClaimBatch,
  selectStaleProcessing,
  shouldAlertRelease,
  shouldDrainAnotherBatch,
  type QueueCandidate,
} from "../../convex/lib/notificationStaging";

const now = 1_700_000_000_000;

function row(
  overrides: Partial<QueueCandidate> & Pick<QueueCandidate, "status" | "createdAtMs">,
): QueueCandidate {
  return {
    channel: "push",
    scheduledForMs: null,
    processingStartedAtMs: null,
    ...overrides,
  };
}

describe("notification delivery", () => {
  it("sends due alerts and holds ones that are not due yet", () => {
    const due = row({ status: "pending", createdAtMs: 2, scheduledForMs: now - 1 });
    const future = row({ status: "pending", createdAtMs: 1, scheduledForMs: now + 60_000 });

    const { claim } = selectClaimBatch({
      pending: [future, due],
      now,
      limit: 10,
    });

    expect(claim).toEqual([due]);
    expect(isDuePending(future, now)).toBe(false);
  });

  it("keeps draining while a batch is full", () => {
    expect(shouldDrainAnotherBatch(NOTIFICATION_BATCH_LIMIT, NOTIFICATION_BATCH_LIMIT)).toBe(true);
    expect(shouldDrainAnotherBatch(NOTIFICATION_BATCH_LIMIT - 1, NOTIFICATION_BATCH_LIMIT)).toBe(false);
  });

  it("reclaims a stuck send and leaves a fresh in-progress send alone", () => {
    const stale = row({
      status: "processing",
      createdAtMs: 1,
      processingStartedAtMs: now - 10 * 60 * 1000,
    });
    const fresh = row({
      status: "processing",
      createdAtMs: 2,
      processingStartedAtMs: now - 1_000,
    });
    const inbox = row({
      status: "processing",
      channel: "in_app",
      createdAtMs: 3,
      processingStartedAtMs: now - 10 * 60 * 1000,
    });

    const reclaimed = selectStaleProcessing({
      processing: [fresh, stale, inbox],
      now,
      staleAfterMs: 5 * 60 * 1000,
      limit: 5,
    });

    expect(reclaimed).toEqual([stale]);
  });

  it("reclaims stuck sends in time order and stops at the limit", () => {
    const older = row({
      status: "processing",
      createdAtMs: 1,
      processingStartedAtMs: now - 20 * 60 * 1000,
    });
    const newer = row({
      status: "processing",
      createdAtMs: 2,
      processingStartedAtMs: now - 10 * 60 * 1000,
    });

    const reclaimed = selectStaleProcessing({
      processing: [newer, older],
      now,
      staleAfterMs: 5 * 60 * 1000,
      limit: 1,
    });

    expect(reclaimed).toEqual([older]);
  });

  it("retries a failed device and drops one the push service has forgotten", () => {
    expect(classifyPushFailure(404)).toBe("gone");
    expect(classifyPushFailure(410)).toBe("gone");
    expect(classifyPushFailure(429)).toBe("retry");
    expect(classifyPushFailure(500)).toBe("retry");
    expect(classifyPushFailure(null)).toBe("retry");
  });

  it("does not claim in_app inbox rows for the push/email worker", () => {
    const inbox = row({
      status: "pending",
      channel: "in_app",
      createdAtMs: 1,
      scheduledForMs: null,
    });
    const push = row({
      status: "pending",
      channel: "push",
      createdAtMs: 2,
      scheduledForMs: now - 1,
    });

    const { claim } = selectClaimBatch({
      pending: [inbox, push],
      now,
      limit: 10,
    });

    expect(claim).toEqual([push]);
  });

  it("schedules a calendar alert for 15 minutes before the release", () => {
    const eventAt = now + 2 * 60 * 60 * 1000;
    const planned = planCalendarAlert(eventAt, now);
    expect(planned).toEqual({
      action: "send",
      scheduledForMs: eventAt - CALENDAR_ALERT_LEAD_MS,
    });

    if (planned.action !== "send" || planned.scheduledForMs == null) {
      throw new Error("expected a future send time");
    }

    const queued = row({
      status: "pending",
      createdAtMs: now,
      scheduledForMs: planned.scheduledForMs,
    });
    expect(isDuePending(queued, planned.scheduledForMs - 1)).toBe(false);
    expect(isDuePending(queued, planned.scheduledForMs)).toBe(true);
  });

  it("sends immediately inside the lead window and skips a release that already passed", () => {
    expect(planCalendarAlert(now + 5 * 60 * 1000, now)).toEqual({
      action: "send",
      scheduledForMs: null,
    });
    expect(planCalendarAlert(now - 2 * 60 * 60 * 1000, now)).toEqual({ action: "skip" });
    expect(SUBSCRIBER_ALERT_PAGE_SIZE).toBeLessThanOrEqual(40);
  });

  it("walks subscribers only inside the alert window, not for releases days away", () => {
    const inThreeDays = now + 3 * 24 * 60 * 60 * 1000;
    expect(shouldAlertRelease(inThreeDays, null, now)).toBe(false);
    // Still alertable once it enters the 15-minute lead, and until the grace ends.
    expect(shouldAlertRelease(now + CALENDAR_ALERT_LEAD_MS, null, now)).toBe(true);
    expect(shouldAlertRelease(now + CALENDAR_ALERT_LEAD_MS + 1, null, now)).toBe(false);
    expect(shouldAlertRelease(now - CALENDAR_ALERT_GRACE_MS, null, now)).toBe(true);
    expect(shouldAlertRelease(now - CALENDAR_ALERT_GRACE_MS - 1, null, now)).toBe(false);
  });

  it("walks a release once and again only if the feed corrects its time", () => {
    const eventAt = now + 10 * 60 * 1000;
    expect(shouldAlertRelease(eventAt, null, now)).toBe(true);
    expect(shouldAlertRelease(eventAt, eventAt, now)).toBe(false);
    expect(shouldAlertRelease(eventAt, eventAt - 60 * 60 * 1000, now)).toBe(true);
  });
});