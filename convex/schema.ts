import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

const nullableString = v.optional(v.union(v.string(), v.null()));
const nullableNumber = v.optional(v.union(v.number(), v.null()));
const nullableBoolean = v.optional(v.union(v.boolean(), v.null()));
const nullableAny = v.optional(v.union(v.any(), v.null()));

export default defineSchema({
  ...authTables,
  // Canonical Pro billing. Legacy fields below are read-only migration inputs.
  proAccounts: defineTable({
    userId: v.id("users"), expiresAtMs: v.number(), legacyExpiresAtMs: v.optional(v.number()), legacyPaymentMode: v.optional(v.union(v.literal("live"), v.literal("test"))), paymentMode: v.optional(v.union(v.literal("live"), v.literal("test"))), hasPaidBefore: v.optional(v.boolean()),
    activeOrderId: v.optional(v.id("proOrders")),
    freeJournalId: v.optional(v.id("tradingAccounts")),
    freeJournalChosen: v.optional(v.boolean()),
    autoRenewEnabled: v.optional(v.boolean()),
    autoRenewPlan: v.optional(v.union(v.literal("monthly"), v.literal("yearly"))),
    autoRenewAmount: v.optional(v.number()),
    autoRenewPolicyVersion: v.optional(v.number()),
    autoRenewAuthorizationCode: v.optional(v.string()),
    autoRenewEmail: v.optional(v.string()),
    autoRenewSignature: v.optional(v.string()),
    autoRenewChannel: v.optional(v.string()),
    autoRenewLast4: v.optional(v.string()),
    autoRenewBrand: v.optional(v.string()),
    autoRenewBank: v.optional(v.string()),
    autoRenewExpMonth: v.optional(v.string()),
    autoRenewExpYear: v.optional(v.string()),
    autoRenewCountryCode: v.optional(v.string()),
    autoRenewNextChargeAtMs: v.optional(v.number()),
    autoRenewFailureCount: v.optional(v.number()),
    autoRenewLeaseUntilMs: v.optional(v.number()),
    autoRenewConsentAtMs: v.optional(v.number()),
    autoRenewConsentVersion: v.optional(v.number()),
    autoRenewOrderId: v.optional(v.id("proOrders")),
    updatedAtMs: v.number(),
  }).index("by_user", ["userId"]).index("by_expiry", ["expiresAtMs"])
    .index("by_auto_renew_due", ["autoRenewEnabled", "autoRenewNextChargeAtMs"]),
  proOrders: defineTable({
    userId: v.id("users"), email: v.string(), reference: v.string(),
    plan: v.union(v.literal("monthly"), v.literal("yearly")), mode: v.union(v.literal("live"), v.literal("test")),
    amount: v.number(), baseAmount: v.number(), currency: v.literal("NGN"),
    status: v.union(v.literal("initializing"), v.literal("pending"), v.literal("paid"), v.literal("failed"), v.literal("abandoned"), v.literal("review"), v.literal("reversed")),
    couponId: v.optional(v.id("proCoupons")), couponCode: v.optional(v.string()), couponReservationActive: v.optional(v.boolean()),
    returnTo: v.string(), reminders: v.boolean(),
    source: v.optional(v.union(v.literal("checkout"), v.literal("auto_renew"))),
    autoRenewRequested: v.optional(v.boolean()),
    accessCode: v.optional(v.string()), checkoutUrl: v.optional(v.string()),
    providerTransactionId: v.optional(v.string()), providerStatus: v.optional(v.string()),
    paidAtMs: v.optional(v.number()), activatedAtMs: v.optional(v.number()), grantStartMs: v.optional(v.number()), grantEndMs: v.optional(v.number()),
    lastCheckedAtMs: v.optional(v.number()), nextCheckAtMs: v.number(), checks: v.number(),
    verificationLeaseUntilMs: v.optional(v.number()), reviewReason: v.optional(v.string()), financialHoldDigest: v.optional(v.string()),
    createdAtMs: v.number(), updatedAtMs: v.number(),
  }).index("by_reference", ["reference"]).index("by_user_created", ["userId", "createdAtMs"])
    .index("by_due", ["nextCheckAtMs"]).index("by_status_created", ["status", "createdAtMs"])
    .index("by_provider_id", ["providerTransactionId"]).index("by_user_coupon", ["userId", "couponId"]),
  proCoupons: defineTable({
    code: v.string(), percentOff: v.number(), enabled: v.boolean(),
    validUntilMs: v.number(), maxUses: v.number(), reservedUses: v.number(), redeemedUses: v.number(),
    firstPurchaseOnly: v.boolean(), betaUsersOnly: v.boolean(), betaCutoffMs: v.number(),
    plan: v.optional(v.union(v.literal("monthly"), v.literal("yearly"))),
    createdAtMs: v.number(), createdBy: v.id("users"),
  }).index("by_code", ["code"]),
  proLegacyPayments: defineTable({
    sourceId: v.string(), source: v.any(), reference: v.string(),
    verification: v.union(v.literal("verified"), v.literal("rejected")),
    verifiedExpiresAtMs: v.optional(v.number()), archivedAtMs: v.number(), actor: v.id("users"),
  }).index("by_source", ["sourceId"]).index("by_reference", ["reference"]),
  proUsage: defineTable({
    userId: v.id("users"), month: v.string(), entriesCreated: v.number(),
  }).index("by_user_month", ["userId", "month"]),
  proWebhookEvents: defineTable({
    digest: v.string(), event: v.string(), reference: v.optional(v.string()),
    orderId: v.optional(v.id("proOrders")), providerId: v.optional(v.string()), createdAtMs: v.number(),
    // Only identifiers are persisted, never card/bank authorization data.
  }).index("by_digest", ["digest"]),
  proBillingAudit: defineTable({
    actor: v.id("users"), action: v.string(), detail: v.string(), createdAtMs: v.number(),
  }).index("by_created", ["createdAtMs"]),
  // Relaunch promo. The counter row is the only seat allocator, so a hundred
  // simultaneous claims cannot hand out the same number.
  promoClaims: defineTable({
    email: v.string(),
    seat: v.number(),
    createdAtMs: v.number(),
    status: v.union(v.literal("reserved"), v.literal("redeemed")),
    redeemedUserId: v.optional(v.id("users")),
    redeemedAtMs: v.optional(v.number()),
    creditedUntilMs: v.optional(v.number()),
  })
    .index("by_email", ["email"])
    .index("by_seat", ["seat"])
    .index("by_redeemer", ["redeemedUserId"]),
  promoCounters: defineTable({
    key: v.string(),
    seatsTaken: v.number(),
    limit: v.number(),
    updatedAtMs: v.number(),
  }).index("by_key", ["key"]),
  users: defineTable({
    name: nullableString,
    fullName: nullableString,
    image: nullableString,
    avatarUrl: nullableString,
    avatarStorageId: v.optional(v.id("_storage")),
    /** Bundled preset avatar, 1-AVATAR_COUNT. Replaces uploaded profile photos. */
    avatarPreset: v.optional(v.number()),
    /** Set when generateUploadUrl is called; consumed by saveAvatar (MC-017). */
    pendingAvatarUploadAtMs: nullableNumber,
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
    role: v.optional(v.string()),
    paymentStatus: v.optional(v.string()),
    subscriptionTier: v.optional(v.string()),
    subscriptionExpiresAtMs: nullableNumber,
    accountDeletionRequestedAtMs: nullableNumber,
  })
    .index("email", ["email"])
    .index("phone", ["phone"]),

  profiles: defineTable({
    externalUserId: v.string(),
    email: v.string(),
    fullName: nullableString,
    avatarUrl: nullableString,
    avatarStorageId: v.optional(v.id("_storage")),
    role: v.optional(v.string()),
    paymentStatus: v.optional(v.string()),
    subscriptionTier: v.optional(v.string()),
    subscriptionExpiresAtMs: nullableNumber,
    journalOnboardedAtMs: nullableNumber,
    journalTourCompletedAtMs: nullableNumber,
    newsAlertsEnabled: v.optional(v.boolean()),
    timezone: nullableString,
    defaultRiskPercent: nullableNumber,
    tradingRiskAlertsEnabled: v.optional(v.boolean()),
    tradingMilestoneAlertsEnabled: v.optional(v.boolean()),
    /** London / NY / Asian session-open pushes. Default on when unset. */
    tradingSessionAlertsEnabled: v.optional(v.boolean()),
    /** Evening nudge to log trades. Default on when unset. */
    journalLogRemindersEnabled: v.optional(v.boolean()),
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_external_user_id", ["externalUserId"])
    .index("by_payment_expires", ["paymentStatus", "subscriptionExpiresAtMs"]),

  tradingAccounts: defineTable({
    userId: v.string(),
    externalId: nullableString,
    name: v.string(),
    broker: nullableString,
    currency: v.string(),
    balance: v.number(),
    startingBalance: nullableNumber,
    status: v.optional(v.string()),
    deletionRequestedAtMs: nullableNumber,
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
    /** Incremented whenever a manual trade changes; used to validate analytics snapshots. */
    statsVersion: v.optional(v.number()),
  })
    .index("by_user", ["userId"])
    .index("by_user_status", ["userId", "status"])
    .index("by_external_id", ["externalId"]),

  tradingJournal: defineTable({
    userId: v.string(),
    journalId: v.optional(v.union(v.id("tradingAccounts"), v.null())),
    externalId: nullableString,
    pair: v.string(),
    direction: v.union(v.literal("buy"), v.literal("sell"), v.literal("long"), v.literal("short")),
    entryPrice: nullableNumber,
    exitPrice: nullableNumber,
    stopLoss: nullableNumber,
    takeProfit: nullableNumber,
    riskPercent: nullableNumber,
    riskAmount: nullableNumber,
    positionSize: nullableNumber,
    pnl: nullableNumber,
    pnlPercent: nullableNumber,
    status: v.union(v.literal("open"), v.literal("closed"), v.literal("cancelled")),
    notes: nullableString,
    journalType: nullableString,
    journalTitle: nullableString,
    richContent: nullableAny,
    journalStatus: v.optional(v.union(
      v.literal("empty"),
      v.literal("draft"),
      v.literal("complete"),
    )),
    journalPreview: nullableString,
    journalUpdatedAtMs: nullableNumber,
    deletionRequestedAtMs: nullableNumber,
    images: nullableAny,
    links: nullableAny,
    screenshots: nullableAny,
    marketCondition: nullableString,
    tags: nullableString,
    entryDateMs: nullableNumber,
    exitDateMs: nullableNumber,
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
    /**
     * Monotonic edit version used by offline replay conflict checks.
     * Optional so existing production rows remain valid without a backfill.
     */
    revision: v.optional(v.number()),
  })
    .index("by_user_created", ["userId", "createdAtMs"])
    .index("by_user_journal_created", ["userId", "journalId", "createdAtMs"])
    .index("by_user_journal_entry_date", ["userId", "journalId", "entryDateMs"])
    .index("by_user_journal_exit_date", ["userId", "journalId", "exitDateMs"])
    .index("by_user_status_created", ["userId", "status", "createdAtMs"])
    .index("by_user_journal_status_created", ["userId", "journalId", "status", "createdAtMs"])
    .index("by_external_id", ["externalId"])
    .index("by_user_external", ["userId", "externalId"]),

  tradeNotebooks: defineTable({
    userId: v.string(),
    journalId: v.id("tradingAccounts"),
    tradeId: v.id("tradingJournal"),
    entryReason: nullableString,
    duringTradeNotes: nullableString,
    postTradeReview: nullableString,
    lessonsLearned: nullableString,
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_trade", ["tradeId"])
    .index("by_journal", ["journalId", "createdAtMs"])
    .index("by_user_updated", ["userId", "updatedAtMs"]),

  /**
   * A single bounded idempotency bucket per user. Keeping receipts together
   * avoids an unbounded receipt row per offline edit on the free-tier VPS.
   */
  offlineMutationReceipts: defineTable({
    userId: v.string(),
    receipts: v.array(v.object({
      clientOperationId: v.string(),
      operation: v.union(
        v.literal("create_entry"),
        v.literal("create_notebook_draft"),
        v.literal("update_entry"),
        v.literal("update_notebook"),
        v.literal("delete_entry"),
      ),
      entityId: v.id("tradingJournal"),
      revision: v.union(v.number(), v.null()),
      createdAtMs: v.number(),
    })),
    updatedAtMs: v.number(),
  }).index("by_user", ["userId"]),

  tradeJournalAttachments: defineTable({
    userId: v.string(),
    journalId: v.id("tradingAccounts"),
    tradeId: v.id("tradingJournal"),
    role: v.union(v.literal("before"), v.literal("after")),
    storageProvider: v.literal("r2"),
    objectKey: v.string(),
    mimeType: v.string(),
    sizeBytes: v.number(),
    width: nullableNumber,
    height: nullableNumber,
    sortOrder: v.number(),
    status: v.union(v.literal("pending"), v.literal("ready"), v.literal("deleted")),
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_trade_role", ["tradeId", "role", "sortOrder"])
    .index("by_journal", ["journalId", "createdAtMs"])
    .index("by_user_created", ["userId", "createdAtMs"])
    .index("by_user_status_created", ["userId", "status", "createdAtMs"])
    .index("by_status_created", ["status", "createdAtMs"]),

  userStorageUsage: defineTable({
    userId: v.string(),
    usedBytes: v.number(),
    attachmentCount: v.number(),
    reservedBytes: v.optional(v.number()),
    reservedCount: v.optional(v.number()),
    updatedAtMs: v.number(),
  }).index("by_user", ["userId"]),

  journalTradeFacts: defineTable({
    userId: v.string(),
    journalId: v.id("tradingAccounts"),
    tradeId: v.id("tradingJournal"),
    analyticsAtMs: v.number(),
    pair: v.string(),
    tags: nullableString,
    pnl: v.number(),
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_trade", ["tradeId"])
    .index("by_user_journal_date", ["userId", "journalId", "analyticsAtMs"]),

  journalTradeFactsBackfills: defineTable({
    userId: v.string(),
    journalId: v.id("tradingAccounts"),
    sourceVersion: v.number(),
    status: v.union(
      v.literal("running"),
      v.literal("complete"),
      v.literal("failed"),
    ),
    cursor: nullableString,
    processedTrades: v.number(),
    startedAtMs: v.number(),
    updatedAtMs: v.number(),
  }).index("by_user_journal", ["userId", "journalId"]),

  journalTradeStats: defineTable({
    userId: v.string(),
    journalId: v.id("tradingAccounts"),
    sourceVersion: v.number(),
    orderedMetricsStale: v.optional(v.boolean()),
    appendState: v.optional(v.object({
      currentWinStreak: v.number(),
      currentLossStreak: v.number(),
      runningPnl: v.number(),
      peakPnl: v.number(),
    })),
    totalTrades: v.number(),
    openTrades: v.number(),
    closedTrades: v.number(),
    cancelledTrades: v.number(),
    closedWithPnl: v.number(),
    wins: v.number(),
    losses: v.number(),
    breakeven: v.number(),
    totalPnl: v.number(),
    grossProfit: v.number(),
    grossLoss: v.number(),
    winPnlSum: v.number(),
    lossAbsSum: v.number(),
    bestTrade: nullableNumber,
    worstTrade: nullableNumber,
    rCount: v.number(),
    rSum: v.number(),
    maxConsecutiveWins: v.number(),
    maxConsecutiveLosses: v.number(),
    maxDrawdown: v.number(),
    processedTrades: v.number(),
    updatedAtMs: v.number(),
  }).index("by_user_journal", ["userId", "journalId"]),

  journalTradeStatsBackfills: defineTable({
    userId: v.string(),
    journalId: v.id("tradingAccounts"),
    sourceVersion: v.number(),
    status: v.union(
      v.literal("running"),
      v.literal("complete"),
      v.literal("failed"),
    ),
    cursor: nullableString,
    totalTrades: v.number(),
    openTrades: v.number(),
    closedTrades: v.number(),
    cancelledTrades: v.number(),
    closedWithPnl: v.number(),
    wins: v.number(),
    losses: v.number(),
    breakeven: v.number(),
    totalPnl: v.number(),
    grossProfit: v.number(),
    grossLoss: v.number(),
    winPnlSum: v.number(),
    lossAbsSum: v.number(),
    bestTrade: nullableNumber,
    worstTrade: nullableNumber,
    rCount: v.number(),
    rSum: v.number(),
    currentWinStreak: v.number(),
    currentLossStreak: v.number(),
    maxConsecutiveWins: v.number(),
    maxConsecutiveLosses: v.number(),
    runningPnl: v.number(),
    peakPnl: v.number(),
    maxDrawdown: v.number(),
    processedTrades: v.number(),
    startedAtMs: v.number(),
    updatedAtMs: v.number(),
  }).index("by_user_journal", ["userId", "journalId"]),

  progressSessions: defineTable({
    userId: v.string(),
    journalId: v.optional(v.union(v.id("tradingAccounts"), v.null())),
    dateKey: v.string(),
    phase: v.union(v.literal("pre_market"), v.literal("post_market")),
    preMarketNotes: nullableString,
    postMarketNotes: nullableString,
    tasks: v.array(v.object({
      id: v.string(),
      label: v.string(),
      phase: v.union(v.literal("pre_market"), v.literal("session"), v.literal("post_market")),
      completed: v.boolean(),
    })),
    sessionStarted: v.boolean(),
    journalCreated: v.boolean(),
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_user_date", ["userId", "dateKey"])
    .index("by_user_journal_date", ["userId", "journalId", "dateKey"]),

  calculatorHistory: defineTable({
    userId: nullableString,
    journalId: v.optional(v.union(v.id("tradingAccounts"), v.null())),
    accountCurrency: nullableString,
    clientId: nullableString,
    pair: nullableString,
    direction: v.optional(v.union(v.literal("buy"), v.literal("sell"), v.null())),
    symbol: nullableString,
    orderType: v.optional(v.union(
      v.literal("buy"),
      v.literal("sell"),
      v.literal("buy_limit"),
      v.literal("sell_limit"),
      v.literal("buy_stop"),
      v.literal("sell_stop"),
      v.null(),
    )),
    entryPrice: nullableNumber,
    stopLossPrice: nullableNumber,
    takeProfitPrice: nullableNumber,
    accountBalance: v.number(),
    riskPercent: v.number(),
    stopLossPips: nullableNumber,
    takeProfitPips: nullableNumber,
    riskAmount: v.number(),
    positionSize: nullableNumber,
    units: nullableNumber,
    pipValue: nullableNumber,
    spreadPips: nullableNumber,
    priceSource: nullableString,
    lotSize: nullableNumber,
    actualRisk: nullableNumber,
    rewardToRisk: nullableNumber,
    potentialProfit: nullableNumber,
    source: v.optional(v.union(v.literal("manual"), v.literal("signal"), v.null())),
    signalId: nullableString,
    status: v.optional(v.union(
      v.literal("open"),
      v.literal("win"),
      v.literal("loss"),
      v.literal("breakeven"),
      v.literal("cancelled"),
      v.null(),
    )),
    pnlAmount: nullableNumber,
    resultR: nullableNumber,
    note: nullableString,
    screenshotUrls: v.optional(v.union(v.array(v.string()), v.null())),
    screenshotStorageIds: v.optional(v.union(v.array(v.id("_storage")), v.null())),
    openedAtMs: nullableNumber,
    closedAtMs: nullableNumber,
    createdAtMs: v.number(),
    updatedAtMs: nullableNumber,
  })
    .index("by_user_created", ["userId", "createdAtMs"])
    .index("by_user_journal_created", ["userId", "journalId", "createdAtMs"])
    .index("by_user_client", ["userId", "clientId"]),

  priceSnapshots: defineTable({
    symbol: v.string(),
    bidPrice: nullableNumber,
    askPrice: nullableNumber,
    midPrice: v.number(),
    source: v.string(),
    isEstimatedBidAsk: v.boolean(),
    providerTimestampMs: nullableNumber,
    updatedAtMs: v.number(),
  }).index("by_symbol", ["symbol"]),

  marketSnapshots: defineTable({
    key: v.string(),
    label: v.string(),
    kind: v.string(),
    rate: nullableNumber,
    bid: nullableNumber,
    ask: nullableNumber,
    changePercent: nullableNumber,
    meta: nullableAny,
    updatedAtMs: v.number(),
  }).index("by_key", ["key"]),

  economicEvents: defineTable({
    externalId: v.string(),
    country: v.string(),
    event: v.string(),
    impact: v.string(),
    scheduledAtMs: v.number(),
    actual: nullableString,
    estimate: nullableString,
    previous: nullableString,
    unit: nullableString,
    /** Official Forex Factory event page. Only linked for current releases. */
    detailUrl: nullableString,
    ingestedAtMs: v.number(),
    /** The scheduledAtMs the subscriber walk already ran for, so it runs once per release. */
    alertsQueuedForMs: nullableNumber,
  })
    .index("by_external_id", ["externalId"])
    .index("by_scheduled", ["scheduledAtMs"])
    .index("by_impact_scheduled", ["impact", "scheduledAtMs"]),

  newsIngestState: defineTable({
    key: v.string(),
    lastIngestAtMs: nullableNumber,
    lastNewsCount: nullableNumber,
    lastError: nullableString,
    ingestLeaseUntilMs: v.optional(v.union(v.number(), v.null())),
    ingestLeaseToken: v.optional(v.union(v.string(), v.null())),
    // Banked only by a pass that wrote the feed, so a failed pass cannot store a
    // digest that hides the gap it left.
    lastFeedDigest: v.optional(v.union(v.string(), v.null())),
    changedFeedPasses: v.optional(v.number()),
    unchangedFeedPasses: v.optional(v.number()),
    updatedAtMs: v.number(),
  }).index("by_key", ["key"]),

  appSettings: defineTable({
    key: v.string(),
    // Nullable so unused typed slots can be cleared (e.g. setAppFont sets valueBoolean: null).
    valueBoolean: nullableBoolean,
    valueString: nullableString,
    valueNumber: nullableNumber,
    updatedAtMs: v.number(),
    updatedByUserId: nullableString,
  }).index("by_key", ["key"]),

  appUpdates: defineTable({
    title: v.string(),
    description: v.string(),
    isActive: v.boolean(),
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
    createdByUserId: nullableString,
  }).index("by_created", ["createdAtMs"]),

  pushSubscriptions: defineTable({
    userId: nullableString,
    endpoint: v.string(),
    p256dhKey: v.string(),
    authKey: v.string(),
    isActive: v.boolean(),
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
    lastVerifiedAtMs: nullableNumber,
  })
    .index("by_user", ["userId"])
    .index("by_user_active", ["userId", "isActive"])
    .index("by_endpoint", ["endpoint"])
    .index("by_active", ["isActive"]),

  ingestorHealth: defineTable({
    key: v.string(),
    recent401Count: v.number(),
    last401AtMs: nullableNumber,
    lastFlushAtMs: nullableNumber,
    backendReachable: v.boolean(),
    updatedAtMs: v.number(),
  }).index("by_key", ["key"]),

  paymentRecords: defineTable({
    userId: v.string(),
    reference: v.string(),
    tier: v.string(),
    amount: v.number(),
    currency: v.string(),
    status: v.string(),
    expiresAtMs: nullableNumber,
    paidAtMs: v.number(),
    metadata: nullableAny,
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_user_paid", ["userId", "paidAtMs"])
    .index("by_reference", ["reference"]),

  notificationQueue: defineTable({
    userId: nullableString,
    channel: v.union(v.literal("push"), v.literal("email"), v.literal("in_app")),
    title: v.string(),
    body: v.string(),
    status: v.union(v.literal("pending"), v.literal("processing"), v.literal("sent"), v.literal("failed")),
    recipientEmail: nullableString,
    tag: nullableString,
    data: nullableAny,
    scheduledForMs: nullableNumber,
    processingStartedAtMs: nullableNumber,
    attempts: v.number(),
    errorMessage: nullableString,
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_status_scheduled", ["status", "scheduledForMs"])
    .index("by_user_created", ["userId", "createdAtMs"])
    .index("by_tag", ["tag"]),

  migrationCheckpoints: defineTable({
    source: v.string(),
    tableName: v.string(),
    externalId: nullableString,
    status: v.union(v.literal("pending"), v.literal("imported"), v.literal("failed"), v.literal("skipped")),
    message: nullableString,
    createdAtMs: v.number(),
    updatedAtMs: v.number(),
  })
    .index("by_source_table", ["source", "tableName"])
    .index("by_status", ["status"]),

  appAuthRateLimits: defineTable({
    key: v.string(),
    action: v.string(),
    email: v.string(),
    count: v.number(),
    windowStartMs: v.number(),
    updatedAtMs: v.number(),
  }).index("by_key", ["key"]),

  /**
   * Bookkeeping that lets an alert cron exit on one indexed read instead of walking
   * every device. Derived state only: deleting a row costs a rebuild, never a reminder.
   */
  alertSweepState: defineTable({
    key: v.string(),
    valueString: nullableString,
    valueNumber: nullableNumber,
    updatedAtMs: v.number(),
  }).index("by_key", ["key"]),
});
