# Convex team migration runbook

Goal: move Poscal's production database to a **new Convex team** so the monthly usage meters
restart, and use the move to leave the 1.3x non-US billing region behind. Written 2026-12-08
before any step was executed. Nothing here deletes the current team — it stays as the rollback.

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

1. **Create the team** — the CLI has no `team` command; use <https://dashboard.convex.dev> →
   Create team. Give it a slug, no card attached. Then tell me the slug.
2. **Approve the Openship panel OAuth** request Qoder already opened, because the maintenance
   freeze and the final release both need a panel build.
3. **Accept the freeze window** (step B1). Roughly 20-45 minutes where nobody can sign in or
   write to a journal. This is the only way to move 850 users without losing writes, which is
   exactly what happened on 2026-12-07: rows written between the export and the deletion were
   unrecoverable except through Convex support.

## Phase A — build the new deployment with no user impact

A1. Create project and production deployment in the new team, **US region** (region cannot be
    changed later, and EU bills 1.3x):
    `npx convex project create poscal-live --team <new-team-slug>` then
    `npx convex deployment create main --type prod --region <us-region>` — confirm the exact
    region slug from the CLI prompt rather than guessing it.
A2. Save the deploy key to a **new** gitignored file `.env.convex-cloud-prod-2`. Never overwrite
    `.env.convex-cloud-prod` while the old deployment is live; that file is the rollback handle.
A3. Dump from the live cloud deployment, not from `convex export` alone, and keep the queue out:
    `POSCAL_DUMP_ENV_FILE=.env.convex-cloud-prod POSCAL_DUMP_OUT=../poscal-backups/dump-<date> \
     node scripts/poscal-convex-dump.mjs`
    `notificationQueue` is skipped by default on purpose — importing 5.4K queued notifications
    into a deployment that already has Brevo and VAPID secrets makes them fire at real users.
A4. Build the import archive with **pinned table ids** (`poscal-convex-build-import-archive.mjs`,
    `POSCAL_BASE_ZIP=../poscal-backups/poscal-convex-2026-10-19.zip`). Table ids are allocated at
    import time; a fresh registry renumbers them and orphans every `_storage` reference, which is
    how avatars get lost.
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
    `JWKS` + `JWT_PRIVATE_KEY` are the ones that decide whether anyone can sign in, and `SITE_URL`
    has to be rewritten to the new `.convex.site` host or auth callbacks land on the old box.
A8. Smoke-test the new deployment directly (a throwaway frontend build pointed at it, or
    `npx convex run status:get`): one sign-in, one journal read, one journal write, one push.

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
- Rotate the old production deploy key once nothing points at it any more.
- Then continue the actual I/O work (calendar/price serving off Convex, reminder sweep by UTC
  offset, retention pruning). A new meter with the same read pattern just postpones the banner to
  the next window.

## Rollback

Until B3 the old deployment is untouched, so rollback is "do nothing". After B3, rollback is a
Vercel and Openship env revert plus a rebuild back to `tangible-cricket-414`. Writes made to the
new deployment after B5 are not present on the old one, so reverting later than that loses them —
which is why B5 verification is a gate, not a formality.
