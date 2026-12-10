# Convex team migration runbook

Goal: move Poscal's production database to a **new Convex team** so the monthly usage meters
restart, and use the move to leave the 1.3x non-US billing region behind.

## Status: moved on 2026-12-08

`poscal-hq:poscal-live:main` = **`decisive-kudu-477`** is the live production backend. Checked
after the release: `scripts/guard-convex-target.mjs` accepts only that deployment (and rejects the
key in `.env.convex-cloud-prod`), the released frontend's CSP `connect-src` names
`https://decisive-kudu-477.convex.cloud` and `.site`, and an unsigned `POST` to
`https://decisive-kudu-477.convex.site/billing/paystack-webhook` returns `401 Invalid webhook`
while the same route on the frozen eu-west box returns `502`.

Still open after the move:

- **B4 needs Daniel's hands** — the Paystack dashboard webhook URL and its secret. A dead webhook
  does not stop payments: `proPayments.reconcileDue` polls Paystack `/transaction/verify/<ref>`
  every minute. What the webhook carries and polling does not is `refund.processed` and
  `charge.dispute.*` review marking (`convex/proBilling.ts`), plus instant confirmation.
- Phase C: this branch re-points `AGENTS.md`, `docs/DATABASE_RELEASE_AND_RECOVERY.md`, the
  `deploy-convex.mjs` production env file and the CSP test at the new box.
- Rotate the previous production deploy key, and take one final export of `tangible-cricket-414`
  before it is decommissioned (keep until >=2027-01-05).
- The Vercel surface could not be checked from here on 2026-12-08: `poscal-preview.vercel.app`
  resolved but the TCP connection timed out, so whether its environment still names the eu-west
  box is **unknown**, not verified.

## Created 2026-12-08 (notes taken before the import)

- Team `poscal-hq` → project `poscal-live` → prod deployment **`decisive-kudu-477`**, region
  **US East (N. Virginia)** → `https://decisive-kudu-477.convex.cloud` and
  `https://decisive-kudu-477.convex.site`.
- **The US hosts have no region segment in the URL.** Every place that builds
  `https://<name>.eu-west-1.convex.cloud` needs the shape fixed, not just the name swapped:
  `scripts/guard-convex-target.mjs:7-8` and the build defaults in `server/production.ts:25-33`.
- Deploy key `poscal-hq-prod-deploy-1` is stored in `.env.convex-cloud-prod-2` (mode 0600,
  ignored by `.gitignore:66`). The old `.env.convex-cloud-prod` stays as the rollback handle.
- Warning-only usage limits now exist where previously there were none: `decisive-kudu-477`
  Database I/O 1 GB/month and 1 GB/day, Data egress 1 GB/month (a day at 1 GB is the Dec 8
  signature); `tangible-cricket-414` Database I/O 3 GB/month plus egress 1 GB/month. All are
  `warning`, never `disable` — `disable` pauses the deployment, which is the outage we are
  trying to avoid.

## Two rules that decide whether the new meter survives

1. **One import, ever, into `poscal-hq`.** Importing re-writes every document and every index row,
   and that charges the new team. Importing yesterday's archive now as a "rehearsal" and then the
   fresh data at cutover would spend the new allowance twice, before a single user arrives.
   Rehearse the pipeline against the self-hosted staging deployment instead, and offline.
2. **No `convex deploy` to `decisive-kudu-477` until the freeze window.** Deploying functions
   registers the 7 intervals in `convex/crons.ts` — including the 1-minute calendar-alert tick and
   the 10-minute ingest — and they start metering an empty deployment immediately. Code and data
   land together, in that window.

## Yesterday's backup: what it is good for

`poscal-backups/cloud-2026-12-07-tangible/snapshot_tangible-cricket-414_*.zip` (22.9 MB, taken
16:33 UTC on 2026-12-07) and `poscal-convex-2026-12-07.zip` are useful as the **pinned table-id and
blob base**, as the rehearsal fixture, and as a rollback reference. They are **not** usable as the
source of the move: they are ~19 hours stale, so importing them would silently roll every user back
to yesterday and drop a full day of journals, trades and signups. The rows must come from a fresh
dump of the live deployment inside the freeze window.

## Measured starting state (2026-12-08, `npx convex deployment usage --env-file .env.convex-cloud-prod`)

| Metric | Day | Month | Free built-in |
| --- | --- | --- | --- |
| Database I/O | 1.150 GB | 1.822 GB | 1 GB |
| Function calls | 117.2K | 181.9K | 1M |
| Data egress | 0.014 GB | 0.063 GB | 1 GB |

- Deployment: `poscal-fx:poscal-live:main` → `tangible-cricket-414` (eu-west-1).
- **No usage limits are configured** on the production deployment (`usage-limits list` is empty),
  so nothing will auto-disable, but sustained overage can still bring HTTP errors.
- The current meter resets on its own at **2027-01-01T00:00Z**. A new team resets immediately.
- Size to move: ~24,773 documents across 40 tables plus 41 `_storage` blobs, 110 MB dashboard
  storage. The import writes every document and index row, so it **charges Database I/O to the
  new team** — measure it in step A4 and compare with the remaining allowance before continuing.

## Only Daniel can do these

1. ~~Create the team~~ — **done**, `poscal-hq`, and the deployment exists (see above).
2. **Approve the Openship panel OAuth** — Qoder opens the consent page; the pasted link is useless
   because it carries a 10-minute `exp` and the callback only answers on a localhost port Qoder
   holds. Re-running `authorize` is safe while the connector reads `ready`. The move needs a panel
   build twice: once for the maintenance freeze, once for the final release.
3. **Accept the freeze window** (step B1). Roughly 20-45 minutes where nobody can sign in or
   write to a journal. This is the only way to move 850 users without losing writes, which is
   exactly what happened on 2026-12-07: rows written between the export and the deletion were
   unrecoverable except through Convex support.
4. **Move the Paystack webhook** in his Paystack dashboard (step B4) — that account is not
   reachable from here, and no card or key detail should be pasted into chat.

## Phase A — build the new deployment with no user impact

A1. **Done** — `poscal-hq:poscal-live:main` = `decisive-kudu-477`, US East.
A2. **Done** — key in `.env.convex-cloud-prod-2`; `.env.convex-cloud-prod` is untouched while the
    old deployment is live, because that file is the rollback handle.
A2b. **Done** — the host change landed with the move. `scripts/deploy-convex.mjs` now defaults
    production to `.env.convex-cloud-prod-2`, so `npm run convex:deploy:production` cannot read the
    frozen box's key by accident, and the guard rejects that key anyway
    (`Production deploy must target decisive-kudu-477, got tangible-cricket-414`). Landing it early
    was the original risk: it repoints the guard and the approval string away from
    `tangible-cricket-414`, so an urgent fix for users still on the old deployment could not ship. Verify the
    branch by building against it, not by releasing it:
    `VITE_CONVEX_URL=https://decisive-kudu-477.convex.cloud npm run build:openship`.
A2c. Rehearse the archive build offline, then import it into an **empty** deployment only.
    `scripts/import-convex-ready-data.sh` uses `convex import --append`, so pointing it at the
    shared staging box would mix production rows into staging ids and make staging untrustworthy
    for the next test. Create a throwaway `rehearsal` deployment in `poscal-hq` for this and delete
    it after; its meter cost is the price of the rehearsal and should be counted against rule 1.
A3. Dump from the live cloud deployment, not from `convex export` alone, and keep the queue out.
    **Do this inside the freeze, not as preparation:** a full read of every table is roughly the
    same order of Database I/O as a month of organic traffic, and the team being read from is still
    serving 850 users until B5. The dump is the last thing taken before the switch, not the first.
    `POSCAL_DUMP_ENV_FILE=.env.convex-cloud-prod POSCAL_DUMP_OUT=../poscal-backups/dump-<date> \
     node scripts/poscal-convex-dump.mjs`
    `notificationQueue` is skipped by default on purpose — importing 5.4K queued notifications
    into a deployment that already has Brevo and VAPID secrets makes them fire at real users.
A4. Build the import archive with **pinned table ids** (`poscal-convex-build-import-archive.mjs`,
    `POSCAL_BASE_ZIP=../poscal-backups/poscal-convex-2026-10-19.zip`). Table ids are allocated at
    import time; a fresh registry renumbers them and orphans every `_storage` reference, which is
    how avatars get lost.
    The builder fetches any blob the base archive lacks, and it only trusted the frozen
    self-hosted hosts — every stored avatar URL now names the live cloud box, so that guard threw.
    Fixed in PR #49 by an explicit host allowlist; verified red/green against a synthetic dump
    (`refusing to fetch foreign host tangible-cricket-414...` became `fetch 404 ...`, and a real
    live avatar returns `200 image/jpeg` with no auth).
    Measured on 2026-12-08 so the fetch cost is known in advance: 851 users, 851 profiles, 72 rows
    carrying an `avatarUrl` (all on `tangible-cricket-414.eu-west-1.convex.cloud`), 36 distinct
    avatar storage ids, 41 `_storage` blobs on the deployment, 35 blobs in the base archive.
A5. Import into the new deployment **before** deploying functions, then deploy code so the schema
    and indexes match: `npx convex import --env-file .env.convex-cloud-prod-2 <archive>` then
    `npx convex deploy --env-file .env.convex-cloud-prod-2`. This is the order that worked on
    2026-12-07; the reverse leaves the import fighting generated indexes.
A6. Verify counts on the new deployment against A3 (users / authAccounts / profiles must be equal,
    plus tradingJournal, tradeNotebooks, tradingAccounts, economicEvents). Record both sides.
A7. Copy the env vars the code reads with `scripts/poscal-convex-sync-env.mjs --from
    .env.convex-cloud-prod --to .env.convex-cloud-prod-2 --rewrite-target <new .convex.site>`.
    Values move through a 0600 temp file, never argv. **Re-verify every copied secret by digest**
    afterwards: 14 of 16 came across clean last time, so a partial failure is easy to miss.
    The 2026-12-07 production set was `BREVO_API_KEY BREVO_CONTACT_LIST_ID CONVEX_SITE_URL
    EMAIL_FROM JWKS JWT_PRIVATE_KEY NEWS_INGEST_SECRET NOTIFICATION_WORKER_SECRET
    PAYMENT_SYNC_SECRET PAYSTACK_SECRET_KEY PRICE_INGEST_SECRET PRO_APP_ORIGIN PRO_PAYMENT_MODE
    REQUIRE_EMAIL_VERIFICATION SITE_URL VAPID_PRIVATE_KEY VAPID_PUBLIC_KEY VAPID_SUBJECT`.
    That list is the 2026-12-07 snapshot, so it predates `PAYSTACK_SECRET_KEY_TEST` (the `sk_test_`
    slot added with the admin live-approval gate). `PAYSTACK_SECRET_KEY` now means the `sk_live_`
    slot only. The sync script copies whatever `convex env list --names-only` reports, so a new var
    carries across without a code change — but it must exist on the source deployment first.
    Correction measured on 2026-12-08 (this step previously said the opposite): `SITE_URL` is
    `https://poscalfx.com`, the user-facing app origin, and must **not** be rewritten. The var that
    carries the old backend host is `CONVEX_SITE_URL`. `JWKS` (396 chars) and `JWT_PRIVATE_KEY`
    (1,703 chars) contain zero occurrences of the old hostname, checked count-only without printing
    values, so copying them unchanged is safe and `NO_REWRITE` is correct.
A7b. After the import and the function deploy, run `convex/storageHostMigration.ts`
    `rewriteStorageHosts` against the **new** deployment with
    `{"target":"https://decisive-kudu-477.convex.cloud"}`. Stored `avatarUrl` strings are absolute
    and the UI renders them directly (`AuthContext` reads `viewer.avatarUrl`), so they still name
    the old box after import; the new CSP does not allow the old host in `img-src`, so avatars
    break without this. Scope is correct as written: `users` + `profiles` are the only tables whose
    stored URL is rendered. `calculatorHistory` also stores `/api/storage/` URLs, but the UI never
    reads them — `convex/calculatorHistory.ts:257` resolves `screenshotStorageIds` through
    `ctx.storage.getUrl()` at read time, which always yields the serving deployment's host.
    `tradeJournalAttachments` are R2 objects (`storageProvider: "r2"` + `objectKey`), so journal
    screenshots survive the move untouched.
A8. Nothing runs against `decisive-kudu-477` until the window: an auth/journal/push smoke test
    needs deployed code, and deployed code arms the crons. That test belongs in B3-B5.

## Phase B — cut over

B1. Turn the maintenance gate on and release: Openship env `VITE_ACCOUNT_MAINTENANCE=true` then a
    fresh build — `src/lib/maintenance.ts` reads it at **build** time, so an env change without a
    build does nothing. Confirm `/healthz` and a page load show the maintenance shell.
B2. Final delta: re-run A3-A6 with the app frozen, then re-check counts. Small enough to repeat.
B3. Point both frontends at the new hosts (`VITE_CONVEX_URL` / `CONVEX_URL` / `*_SITE_URL` on
    Vercel and Openship) and rebuild. `scripts/guard-convex-target.mjs:6-8` pins
    `tangible-cricket-414`, and `server/production.ts:25-33` carries the same hosts as build
    defaults, so both need a code change merged before the release that flips them.
B4. Move the **Paystack webhook** to the new `https://<new>.convex.site/billing/paystack-webhook`
    in the Paystack dashboard, and confirm `PRO_PAYMENT_MODE` is unchanged on the target.
B5. Release `VITE_ACCOUNT_MAINTENANCE=false` with a build, then verify: live sign-in, journal
    create/edit, one avatar image (must come from the new cloud host, not `convex.poscalfx.com`),
    and `npx convex logs` shows no sustained error rate.
B6. Lift the gate only after B5 passes. Journal writes are the thing to check first — that is the
    path he has said must not break.

## Phase C — settle

- Leave the old team running and untouched for at least two weeks as the rollback. Do not delete
  it, and do not delete its rows, to "save" the meter: it is the only copy that predates this
  migration and the 2026-10-19 archive is already stranded on the frozen VPS box.
- Update `AGENTS.md` hosting section, `docs/DATABASE_RELEASE_AND_RECOVERY.md`, the guard constants
  and `.gitignore`d env files to name the new team, and record the new reset date.
  **Partly done 2026-12-08:** the docs, the guard and `deploy-convex.mjs` name `poscal-hq` /
  `decisive-kudu-477`. The meter-reset anchor for the new team has not been measured, so it is
  still unrecorded — do not assume the old 2027-01-01 date carried over.
- Rotate the old production deploy key once nothing points at it any more.
- Then continue the actual I/O work (calendar/price serving off Convex, reminder sweep by UTC
  offset, retention pruning). A new meter with the same read pattern just postpones the banner to
  the next window.

## Rollback

Until B3 the old deployment is untouched, so rollback is "do nothing". After B3, rollback is a
Vercel and Openship env revert plus a rebuild back to `tangible-cricket-414`. Writes made to the
new deployment after B5 are not present on the old one, so reverting later than that loses them —
which is why B5 verification is a gate, not a formality.
