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

// Session opens sit on the UTC hour, so only the first five minutes of hours 0, 8,
// 13 and 17 can announce one. A tick outside that window read every device for days
// that were already sent.
crons.cron(
  "trading session open alerts",
  "0-4 0,8,13,17 * * *",
  internal.tradingSessionNotifications.enqueueDueSessionAlert,
  {},
);

// Reminders are timezone-local and due for one hour a day. The sweep asks an hour gate
// first, so hours in which nobody's clock reads eight cost one indexed read. A fixed
// minute keeps the ticks from drifting out of the gate's hour.
crons.hourly(
  "journal log reminders",
  { minuteUTC: 7 },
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
