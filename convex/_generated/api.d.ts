/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as BrevoOTP from "../BrevoOTP.js";
import type * as BrevoOTPPasswordReset from "../BrevoOTPPasswordReset.js";
import type * as admin from "../admin.js";
import type * as auth from "../auth.js";
import type * as authRateLimit from "../authRateLimit.js";
import type * as authSettings from "../authSettings.js";
import type * as brevoContacts from "../brevoContacts.js";
import type * as calculatorHistory from "../calculatorHistory.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as journalCalendar from "../journalCalendar.js";
import type * as journalTradeFacts from "../journalTradeFacts.js";
import type * as journalTradeStats from "../journalTradeStats.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_authProfilePrivileges from "../lib/authProfilePrivileges.js";
import type * as lib_backgroundWork from "../lib/backgroundWork.js";
import type * as lib_brevoContacts from "../lib/brevoContacts.js";
import type * as lib_brevoEmail from "../lib/brevoEmail.js";
import type * as lib_economicEventMerge from "../lib/economicEventMerge.js";
import type * as lib_emailVerificationPolicy from "../lib/emailVerificationPolicy.js";
import type * as lib_ffCalendarFeed from "../lib/ffCalendarFeed.js";
import type * as lib_journalStats from "../lib/journalStats.js";
import type * as lib_notificationStaging from "../lib/notificationStaging.js";
import type * as lib_proAccess from "../lib/proAccess.js";
import type * as lib_proValidators from "../lib/proValidators.js";
import type * as lib_profileOwnership from "../lib/profileOwnership.js";
import type * as lib_sessionInvalidation from "../lib/sessionInvalidation.js";
import type * as lib_tradeValidation from "../lib/tradeValidation.js";
import type * as lib_tradingAlerts from "../lib/tradingAlerts.js";
import type * as lib_tradingSessionAlerts from "../lib/tradingSessionAlerts.js";
import type * as lib_updateJournalStats from "../lib/updateJournalStats.js";
import type * as lib_welcomeEmailCopy from "../lib/welcomeEmailCopy.js";
import type * as news from "../news.js";
import type * as newsHttp from "../newsHttp.js";
import type * as newsIngest from "../newsIngest.js";
import type * as notifications from "../notifications.js";
import type * as notificationsHttp from "../notificationsHttp.js";
import type * as notificationsNode from "../notificationsNode.js";
import type * as prices from "../prices.js";
import type * as pricesHttp from "../pricesHttp.js";
import type * as proBilling from "../proBilling.js";
import type * as proHttp from "../proHttp.js";
import type * as proPayments from "../proPayments.js";
import type * as profiles from "../profiles.js";
import type * as progressSessions from "../progressSessions.js";
import type * as status from "../status.js";
import type * as storageHostMigration from "../storageHostMigration.js";
import type * as tradeJournalAttachments from "../tradeJournalAttachments.js";
import type * as tradingJournal from "../tradingJournal.js";
import type * as tradingJournals from "../tradingJournals.js";
import type * as tradingSessionNotifications from "../tradingSessionNotifications.js";
import type * as users from "../users.js";
import type * as welcomeEmail from "../welcomeEmail.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  BrevoOTP: typeof BrevoOTP;
  BrevoOTPPasswordReset: typeof BrevoOTPPasswordReset;
  admin: typeof admin;
  auth: typeof auth;
  authRateLimit: typeof authRateLimit;
  authSettings: typeof authSettings;
  brevoContacts: typeof brevoContacts;
  calculatorHistory: typeof calculatorHistory;
  crons: typeof crons;
  http: typeof http;
  journalCalendar: typeof journalCalendar;
  journalTradeFacts: typeof journalTradeFacts;
  journalTradeStats: typeof journalTradeStats;
  "lib/auth": typeof lib_auth;
  "lib/authProfilePrivileges": typeof lib_authProfilePrivileges;
  "lib/backgroundWork": typeof lib_backgroundWork;
  "lib/brevoContacts": typeof lib_brevoContacts;
  "lib/brevoEmail": typeof lib_brevoEmail;
  "lib/economicEventMerge": typeof lib_economicEventMerge;
  "lib/emailVerificationPolicy": typeof lib_emailVerificationPolicy;
  "lib/ffCalendarFeed": typeof lib_ffCalendarFeed;
  "lib/journalStats": typeof lib_journalStats;
  "lib/notificationStaging": typeof lib_notificationStaging;
  "lib/proAccess": typeof lib_proAccess;
  "lib/proValidators": typeof lib_proValidators;
  "lib/profileOwnership": typeof lib_profileOwnership;
  "lib/sessionInvalidation": typeof lib_sessionInvalidation;
  "lib/tradeValidation": typeof lib_tradeValidation;
  "lib/tradingAlerts": typeof lib_tradingAlerts;
  "lib/tradingSessionAlerts": typeof lib_tradingSessionAlerts;
  "lib/updateJournalStats": typeof lib_updateJournalStats;
  "lib/welcomeEmailCopy": typeof lib_welcomeEmailCopy;
  news: typeof news;
  newsHttp: typeof newsHttp;
  newsIngest: typeof newsIngest;
  notifications: typeof notifications;
  notificationsHttp: typeof notificationsHttp;
  notificationsNode: typeof notificationsNode;
  prices: typeof prices;
  pricesHttp: typeof pricesHttp;
  proBilling: typeof proBilling;
  proHttp: typeof proHttp;
  proPayments: typeof proPayments;
  profiles: typeof profiles;
  progressSessions: typeof progressSessions;
  status: typeof status;
  storageHostMigration: typeof storageHostMigration;
  tradeJournalAttachments: typeof tradeJournalAttachments;
  tradingJournal: typeof tradingJournal;
  tradingJournals: typeof tradingJournals;
  tradingSessionNotifications: typeof tradingSessionNotifications;
  users: typeof users;
  welcomeEmail: typeof welcomeEmail;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
