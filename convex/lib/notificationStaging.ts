/** Calendar pushes go out this long before the release. */
export const CALENDAR_ALERT_LEAD_MS = 15 * 60 * 1000;

/** A release that already started can still be announced inside this window. */
export const CALENDAR_ALERT_GRACE_MS = 30 * 60 * 1000;

/**
 * One delivery pass. A full pass schedules another so the rest still go out.
 * Bounds how many sends one worker tick claims ahead of interactive traffic.
 */
export const NOTIFICATION_BATCH_LIMIT = 20;

/**
 * Device rows written per enqueue transaction. The next page continues the rest.
 * Sized to keep one transaction's sequential reads well inside Convex's
 * 1-second user-code budget per mutation.
 */
export const SUBSCRIBER_ALERT_PAGE_SIZE = 40;

/** Gap between subscriber pages so interactive queries can run. */
export const NOTIFICATION_PAGE_DELAY_MS = 5_000;

/** Gap before the next delivery pass. Immediate rescheduling pinned the backend. */
export const NOTIFICATION_DRAIN_DELAY_MS = 15_000;

export type NotificationChannel = "push" | "email" | "in_app";

export type QueueCandidate = {
  status: "pending" | "processing" | "sent" | "failed";
  channel?: NotificationChannel;
  scheduledForMs?: number | null;
  processingStartedAtMs?: number | null;
  createdAtMs: number;
};

export type CalendarAlertPlan =
  | { action: "skip" }
  | { action: "send"; scheduledForMs: number | null };

export type PushFailureKind = "gone" | "retry";

export function isDuePending(row: QueueCandidate, now: number): boolean {
  if (row.status !== "pending") return false;
  return row.scheduledForMs == null || row.scheduledForMs <= now;
}

export function isStaleProcessing(row: QueueCandidate, now: number, staleAfterMs: number): boolean {
  if (row.status !== "processing") return false;
  if (row.processingStartedAtMs == null) return false;
  return row.processingStartedAtMs <= now - staleAfterMs;
}

function byCreatedAt(left: QueueCandidate, right: QueueCandidate): number {
  return left.createdAtMs - right.createdAtMs;
}

/** in_app rows stay in the inbox; the push/email worker must not claim them. */
export function isWorkerDeliverableChannel(channel?: NotificationChannel): boolean {
  return channel !== "in_app";
}

/** Due rows are claimed in time order. Future rows stay pending until their time. */
export function selectClaimBatch<T extends QueueCandidate>(input: {
  pending: T[];
  processing: T[];
  now: number;
  limit: number;
  staleAfterMs: number;
}): { claim: T[] } {
  const due = input.pending
    .filter((row) => isWorkerDeliverableChannel(row.channel) && isDuePending(row, input.now))
    .sort(byCreatedAt);
  const stale = input.processing
    .filter((row) => isWorkerDeliverableChannel(row.channel) && isStaleProcessing(row, input.now, input.staleAfterMs))
    .sort(byCreatedAt);
  return { claim: [...due, ...stale].slice(0, Math.max(0, input.limit)) };
}

/** A full batch means more due work may still be waiting, so the worker should run again. */
export function shouldDrainAnotherBatch(claimedCount: number, limit: number): boolean {
  return limit > 0 && claimedCount >= limit;
}

/** 404/410 means the device is gone. Anything else can be retried for that same device. */
export function classifyPushFailure(statusCode: number | null): PushFailureKind {
  if (statusCode === 404 || statusCode === 410) return "gone";
  return "retry";
}

export function planCalendarAlert(eventScheduledAtMs: number, now: number): CalendarAlertPlan {
  if (eventScheduledAtMs < now - CALENDAR_ALERT_GRACE_MS) {
    return { action: "skip" };
  }

  const sendAt = eventScheduledAtMs - CALENDAR_ALERT_LEAD_MS;
  if (sendAt <= now) {
    return { action: "send", scheduledForMs: null };
  }

  return { action: "send", scheduledForMs: sendAt };
}

/**
 * Each release earns one subscriber walk per scheduled time, and only once it is
 * close enough to matter. Walking the whole week on every ingest re-read every
 * device for every release, which is what exhausted the plan's database I/O.
 * A feed correction to `scheduledAtMs` mismatches the claim and earns a new walk.
 */
export function shouldAlertRelease(
  scheduledAtMs: number,
  alertsQueuedForMs: number | null | undefined,
  now: number,
): boolean {
  if (alertsQueuedForMs === scheduledAtMs) return false;
  return (
    scheduledAtMs >= now - CALENDAR_ALERT_GRACE_MS
    && scheduledAtMs <= now + CALENDAR_ALERT_LEAD_MS
  );
}
