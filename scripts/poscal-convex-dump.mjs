#!/usr/bin/env node
// Dumps Convex tables to snapshot-format JSONL using short per-table reads, so
// that a full `convex export` (a single long read that wedges this SQLite box)
// is never needed. Children are read first and parents last so an interrupted
// run cannot leave rows that reference a missing parent.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";

const envFile = process.env.POSCAL_DUMP_ENV_FILE ?? ".env.local";
const outDir = process.env.POSCAL_DUMP_OUT ?? "../poscal-backups/dump-latest";
const skip = new Set((process.env.POSCAL_DUMP_SKIP ?? "notificationQueue")
  .split(",").map((s) => s.trim()).filter(Boolean));

// Children first, identity tables last.
const TABLES = [
  "tradingJournal", "tradeNotebooks", "tradeJournalAttachments", "tradingAccounts",
  "journalTradeFacts", "journalTradeFactsBackfills", "journalTradeStats",
  "journalTradeStatsBackfills", "progressSessions", "calculatorHistory",
  "paymentRecords", "proAccounts", "proOrders", "proCoupons", "proUsage",
  "proBillingAudit", "proLegacyPayments", "proWebhookEvents",
  "priceSnapshots", "marketSnapshots", "marketNews", "economicEvents",
  "newsIngestState", "ingestorHealth", "signals",
  "appUpdates", "appSettings", "appAuthRateLimits", "authRateLimits",
  "migrationCheckpoints", "userStorageUsage", "offlineMutationReceipts",
  "pushSubscriptions", "notificationQueue",
  "authVerifiers", "authSessions", "authRefreshTokens", "authVerificationCodes",
  "profiles", "authAccounts", "users",
];

const parseResult = (raw) => {
  const start = raw.search(/[[{]/);
  if (start === -1) throw new Error(`no JSON in output: ${raw.slice(0, 200)}`);
  return JSON.parse(raw.slice(start));
};

mkdirSync(outDir, { recursive: true });
const manifest = join(outDir, "dump.log");
const log = (line) => {
  console.log(line);
  appendFileSync(manifest, `${new Date().toISOString()} ${line}\n`);
};

let consecutiveFailures = 0;
const results = [];

for (const table of TABLES) {
  if (skip.has(table)) {
    results.push({ table, status: "skipped" });
    log(`skip ${table}`);
    continue;
  }
  try {
    const raw = execFileSync("npx", [
      "convex", "run", "--inline-query", `await ctx.db.query("${table}").collect()`,
      "--env-file", envFile,
    ], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
    const docs = parseResult(raw);
    if (!Array.isArray(docs)) throw new Error(`expected an array, got ${typeof docs}`);
    const dir = join(outDir, table);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "documents.jsonl"),
      docs.map((d) => JSON.stringify(d)).join("\n") + (docs.length ? "\n" : ""));
    results.push({ table, status: "ok", docs: docs.length });
    log(`ok ${table} ${docs.length}`);
    consecutiveFailures = 0;
  } catch (err) {
    consecutiveFailures += 1;
    const detail = String(err?.stderr ?? err?.message ?? err).split("\n")[0];
    results.push({ table, status: "failed", detail });
    log(`FAIL ${table}: ${detail}`);
    if (consecutiveFailures >= 3) {
      log("aborting: 3 consecutive failures, backend is not serving");
      break;
    }
  }
  execFileSync("sleep", [String(process.env.POSCAL_DUMP_GAP ?? "2")]);
}

writeFileSync(join(outDir, "results.json"), JSON.stringify(results, null, 2) + "\n");
const failed = results.filter((r) => r.status === "failed");
log(`done: ok=${results.filter((r) => r.status === "ok").length} failed=${failed.length} skipped=${results.filter((r) => r.status === "skipped").length}`);
process.exit(failed.length ? 1 : 0);
