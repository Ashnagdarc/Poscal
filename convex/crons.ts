import { cronJobs } from "convex/server";

import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "process notification queue",
  { minutes: 1 },
  internal.notificationsNode.processPendingBatch,
  // Each pass claims a bounded batch. A full batch schedules another pass after a short gap.
  { limit: 20 },
);

// Keep pulling the free Forex Factory week feed. force skips the short burst gate
// so a quiet app still receives new prints. JSON is the schedule; XML adds the link.
crons.interval(
  "ingest economic calendar",
  { minutes: 10 },
  internal.newsIngest.runIngest,
  { force: true },
);

// A release is walked once, inside its 15-minute lead window. A minute tick keeps
// that lead accurate without re-reading every device for every release in the week.
crons.interval(
  "economic calendar release alerts",
  { minutes: 1 },
  internal.news.enqueueDueCalendarAlerts,
  {},
);

// Session opens are on the UTC hour; a 1-minute tick keeps the 5-minute grace window.
crons.interval(
  "trading session open alerts",
  { minutes: 1 },
  internal.tradingSessionNotifications.enqueueDueSessionAlert,
  {},
);

// Journal log reminders are timezone-local and due for a full hour, so an hourly
// sweep still lands inside every subscriber's window while reading each profile a
// quarter as often. Duplicate sends are blocked by the per-local-day queue tag.
crons.interval(
  "journal log reminders",
  { minutes: 60 },
  internal.tradingSessionNotifications.enqueueDueJournalLogReminders,
  {},
);

crons.interval("reconcile Pro payments", { minutes: 1 }, internal.proPayments.reconcileDue, {});

crons.interval(
  "charge due Pro auto-renewals",
  { minutes: 15 },
  internal.proPayments.runAutoRenewDue,
  {},
);

export default crons;
