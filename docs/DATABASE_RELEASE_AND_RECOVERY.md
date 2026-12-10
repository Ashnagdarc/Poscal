# Database release and recovery policy

Poscal production data lives in the Convex Cloud deployment
`decisive-kudu-477` (team `poscal-hq`, free tier) since the 2026-12-08 team move.
Branch testing, schema rehearsal and migration development must never use that
deployment.

## Environment boundaries

| Environment | Backend | Data | Purpose |
| --- | --- | --- | --- |
| Development | local Convex or a developer-only deployment | synthetic data | normal implementation work |
| Staging | `https://convex-staging.poscalfx.com` (self-hosted) | synthetic or explicitly approved snapshot | release and migration rehearsal |
| Production | `https://decisive-kudu-477.convex.cloud` on Convex Cloud | live user data | reviewed releases only |
| Previous production | `tangible-cricket-414` (eu-west, **frozen**) | the 2026-12-07 cutover copy, plus any writes it took before it stopped | rollback until >=2027-01-05; never app traffic |
| Rollback source | `https://convex.poscalfx.com` (self-hosted, **frozen**) | the pre-cutover copy, untouched | rollback and read-only comparison only; never app traffic |

Production is the only writable deployment. The repository guard approves
`*.convex.cloud` only for `decisive-kudu-477`; builds that still point at a frozen
host fail, and so do deploys, imports and any non-read action against either frozen
backend. The `Convex Cloud DR refresh` workflow predates the cloud cutover and still
pins the frozen self-hosted host as its source — treat it as stale until it is reworked.

The current Openship host is not an appropriate place for another permanent
Convex installation without a capacity change: staging should run on a separate
server so a production host outage cannot take out both environments.

## Required release flow

1. Open a pull request. CI must pass lint, typecheck, unit tests and the browser
   smoke test.
2. Review every schema or data change for backward compatibility. Use additive
   fields/indexes first; make backfills resumable and idempotent.
3. Deploy the exact commit to the isolated staging Convex deployment with
   `npm run convex:deploy:staging`.
4. Rehearse any import/backfill in staging. Record table counts and critical
   invariants before and after the rehearsal.
5. Test the staging frontend against the staging backend. Production URLs are
   rejected by the build guard.
6. Merge only after review. Before a production backend release, create and
   verify a fresh off-server backup.
7. For the approved release invocation only, set
   `POSCAL_PRODUCTION_APPROVAL=deploy:decisive-kudu-477`, then run
   `npm run convex:deploy:production` (it reads `.env.convex-cloud-prod-2`; override the
   file with `POSCAL_CONVEX_ENV_FILE` only for a deliberate exception).

8. Verify sign-in, user counts, journal reads/writes, billing access and error
   logs. Roll forward or restore using the incident flow below.

The production approval variable is intentionally action-scoped. Do not save it
in an environment file or CI secret.

## Staging environment file

Copy `.env.staging.example` to `.env.staging.local` and fill it with the
isolated self-hosted staging URL and admin key. Completed environment files are
gitignored. A staging deploy fails if its URL equals production or if it points
to Convex Cloud.

## Backup policy

Production is Convex Cloud, so a logical export is a supported, non-destructive
operation there — unlike the single-node SQLite backend, where a long export read
blocks writers and has repeatedly taken the service down. Production has two
distinct backup needs:

1. **Portable data recovery:** `npx convex export --include-file-storage` against
   `decisive-kudu-477` (`.env.convex-cloud-prod-2`), stored off-instances. This is the
   live backup path. Before the frozen eu-west box is decommissioned, export it once
   more so any write it accepted after the move is not lost with it.
2. **Infrastructure recovery (legacy):** Openship still snapshots the frozen
   self-hosted volumes to the private `r2-poscal-backups` destination. That copy
   is the pre-cutover state and stops advancing on the day of the flip.

The Openship volume policy must be enabled with:

- daily schedule;
- seven successful restore points retained;
- R2 as the off-server destination;
- a pre-deploy snapshot once the backup duration is proven acceptable;
- pruning only after a newer backup has succeeded.

Never delete the only known-good restore point. Retention cleanup is allowed
only after the newest run is `Succeeded`, has a non-zero archive size, and the
R2 destination verification is current. At least two successful copies must
remain after any manual deletion.

## Cutover provenance (2026-12-07 cloud cutover, 2026-12-08 team move)

`decisive-kudu-477` took its data in **one** `npx convex import` of an archive built from a
fresh dump of `tangible-cricket-414` inside the freeze window, with the table ids pinned to
the 2026-10-19 base archive, and `convex deploy` only **after** the import. The same rules as
below apply to that step, including leaving `notificationQueue` out. `docs/CONVEX_TEAM_MIGRATION.md`
records the counts recorded on both sides at the time of the move.

`tangible-cricket-414` was loaded from a per-table dump of the frozen backend
(`scripts/poscal-convex-dump.mjs`), normalised to the exact number encoding
`convex export` uses (`scripts/poscal-convex-normalize-dump.mjs`, proven
byte-identical against the 2026-10-19 official export), then assembled by
`scripts/poscal-convex-build-import-archive.mjs`, which reuses the table ids pinned
in that archive. The import ran **before** `convex deploy`, because table ids are
allocated at import time and a deployment that already has functions assigns those
same ids to different tables.

- 40 tables / 19,299 rows / 41 file-storage blobs; users 850 = authAccounts 850 =
  profiles 850.
- `notificationQueue` (103,870 stale rows) was deliberately left out: the deployed
  one-minute queue processor would otherwise have emailed and pushed real users
  stale data the moment functions landed.
- Never build an archive from raw `convex data` or `--inline-query` output. That
  printer renders a whole-number float64 as a bare integer, which imports as int64.
  Normalise first, then verify with `typeof` — int64 surfaces as `bigint`.
- Stored avatar URLs were repointed by `storageHostMigration:rewriteStorageHosts`.
  58 of them referenced `helpful-sturgeon-546`, a standby Convex had disabled, so
  those avatars were already serving 400s in production.

## Standby and DR refresh

The `Convex Cloud DR refresh` workflow predates the cutover: it pins the frozen
self-hosted host as its source and `helpful-sturgeon-546` as its destination, and
the scheduled copy is paused because the owning Convex team exceeded its free-plan
database allowance. It does not back up current production and must not be
described as doing so until it is re-pointed at `decisive-kudu-477`.

Required GitHub Actions secrets:

- `POSCAL_SELF_HOSTED_CONVEX_ADMIN_KEY`: the self-hosted admin key;
- `POSCAL_CLOUD_DR_DEPLOY_KEY`: a key scoped to the standby with only data view and
  backup import access.

A standby must never hold send-capable secrets while it has deployed functions:
`convex/crons.ts` registers six jobs at 1–15 minute intervals covering email, push
and Pro billing, and the optional-background-work switch does not gate the
notification sender or payments. Keep a refreshed standby data-only, and add
`BREVO_API_KEY` / `VAPID_PRIVATE_KEY` only during an approved failover that also
switches routing and preserves the single-writer rule.

## Verification and restore drills

A green upload is necessary but not sufficient. Monthly:

1. Provision a throwaway, isolated self-hosted Convex deployment.
2. Restore the selected backup or import the logical export there, never into
   production.
3. Deploy the matching Git revision and environment-variable set.
4. Compare table counts and verify representative auth, user, journal,
   subscription and file-storage records.
5. Record recovery time and failures, then destroy the throwaway deployment.

The target objectives are a 24-hour recovery point (daily backups) and a
four-hour recovery time once the restore drill is automated and proven.

## Incident recovery

1. Stop writers or put the frontend in maintenance mode.
2. Preserve the damaged state with a new backup if the incident permits it.
3. Select a verified restore point and restore into isolation first.
4. Confirm counts and invariants, then explicitly approve the destructive
   production restore.
5. Restore code and environment variables separately; Convex data snapshots do
   not contain either.
6. Re-enable traffic gradually and monitor errors, authentication and writes.

## Failover limitation

Periodic export/import is a backup and standby refresh, not live replication.
Running two writable Convex deployments would create divergent IDs, auth state,
scheduled jobs and application data. Poscal therefore has one writable production
deployment, and the frozen self-hosted backend is a static pre-cutover copy rather
than a hot standby: rolling back to it loses every write made after the flip and
needs the matching code, environment variables and frontend URLs moved with it. A
future managed-cloud failover requires an explicit architecture change, tested
cutover routing and a single-writer procedure; it must not be described as
automatic sync until those are implemented and tested.
