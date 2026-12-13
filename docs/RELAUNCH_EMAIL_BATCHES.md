# Poscal relaunch email — batch send tracker

Campaigns **6–10** on the `poscalfx@gmail.com` Brevo account, all titled
`Poscal relaunch - batch N of 5 (Dec DD)`.
Audience: list **2 "Poscal Users"** (856 subscribers, 0 blacklisted). Sender **id 2**
`Poscal <noreply@mail.poscalfx.com>` (active, on the authenticated `mail.poscalfx.com` domain).
Reply-To: `poscalfx@gmail.com`.

**Nothing has been sent yet — five campaigns are scheduled.** Do not trigger any of them manually;
that would double-send the batch. Campaigns **1–5 are the abandoned first attempt** (`suspended`, they
carry the two defects described below); they were built first and cannot be deleted once scheduled.

## Batch ledger

Sliced by **contact id**, not by offset. List 2 holds ids 3–859 with exactly one absent (**857**), which
is 856 contacts across an 857-wide span — verified by boundary probes at offsets 0/200/400/600/700/800/
830/845/850/852/853/854/855, all of which map `id = offset + 3` until offset 854 jumps to `+ 4`. Id-based
slices are therefore stable and cannot overlap, even if list 2 is later edited.

| # | Campaign | List | Contact ids | Size | Scheduled (WAT) | Delivered | Errors | Status |
| - | -------- | ---- | ----------- | ---- | --------------- | --------- | ------ | ------ |
| 1 | 6 | 6 | 3–174 | 172 | 2026-12-15 11:00 | — | — | queued |
| 2 | 7 | 7 | 175–346 | 172 | 2026-12-16 11:00 | — | — | queued |
| 3 | 8 | 8 | 347–518 | 172 | 2026-12-17 11:00 | — | — | queued |
| 4 | 9 | 9 | 519–690 | 172 | 2026-12-18 11:00 | — | — | queued |
| 5 | 10 | 10 | 691–859 minus 857 | 168 | 2026-12-19 11:00 | — | — | queued |

Total 856, matching list 2 exactly. `scheduledAt` was submitted as UTC (`…T10:00:00.000Z`); Brevo stores
it in the account timezone, so it reads back as 11:00 +01:00.

All batch lists live in Brevo folder **5 "Poscal relaunch Dec 2026"**. Campaigns 7–10 are `replicate`
copies of campaign 6, each renamed and pointed at its own batch list via `recipients.listIds`.

## The two first-attempt defects, and how they were cleared

Campaigns 1–5 each carried:

- **`toField` = `{{ contact.FIRSTNAME }} `** — which, with the template language inactive, prints
  literally in the recipient's **To** line.
- **A 2.3 MB attachment** (`img.mailinblue.com/12414471-1/attachments/4ebecfed-…png`) — the original
  2172×724 banner PNG, attached from the editor instead of uploaded to Media, so every recipient would
  download 2.3 MB.

Neither field can be cleared on an existing campaign: `toField: ""` / `" "` and `attachmentUrl: ""` are
all rejected with `missing_parameter`, and omitting them leaves the stored value untouched. Both are
also propagated by `replicate`, which is why the defect spread from campaign 1 to 2–5.

**They do not exist on a campaign built with `create_email_campaign`.** Omitting `toField` and
`attachmentUrl` at creation yields `toField: ""` and no `attachmentFile` key at all, while still giving
`type: "classic"`, `[DEFAULT_HEADER]` / `[DEFAULT_FOOTER]` and `mirrorActive: true`. So the fix was to
create a clean campaign 6, replicate it into 7–10, and suspend 1–5. Verified 2026-12-13: only 6–10 are
`queued`, their `remaining` counts sum to 856, and each points at exactly one batch list.

Scheduled campaigns cannot be deleted even after suspension — `delete_email_campaign` returns
`403 permission_denied: Campaign once scheduled can not be deleted`. The correct status value is
**`suspended`**, not `pause`; `pause` is rejected by the enum. Campaigns 1–5 therefore remain in the
account as suspended records.

## Why batching

The account is on the Free plan: **300 email sends per day, all traffic combined**.
`convex/authRateLimit.ts:14` sets `AUTH_EMAIL_DAILY_MAX = 240`, deliberately reserving 60 of
those 300 for notifications and recovery. A single 856-recipient campaign would deliver to
only 300 contacts and leave the rest unsent, while also competing with signup OTPs.

Budget per send day with the largest batch (172 emails):

| Use | Cap |
| --- | --- |
| Campaign batch (actual) | 172 (168 on the last day) |
| Auth (verify / reset) — app-enforced ceiling | 240 |
| Brevo hard ceiling (all traffic) | 300 |

172/day leaves 128 of Brevo headroom. The caps are not additive: auth volume below 128/day cannot
hit the 300 ceiling, and above that the app's own 240 limit binds first. Actual auth volume is
currently under 1/day (11 requests in the last 30 days), so this is comfortable unless signups spike
above ~120 in a single day — if they do, pause the next batch.

## Daily procedure

Nothing manual. Campaigns **6–10** are `queued` in Brevo and fire on their own at 11:00 WAT on
Dec 15–19. The only per-day task is to read the analytics ~2h after each send and fill in the
Delivered / Errors columns of the ledger above.

To stop the sequence: `email_campaign_management_update_campaign_status` with `status: "suspended"` per
campaign (ids 6–10 — **not** 1–5, which are already suspended), or unschedule in the UI. To restart one,
set it back to `queued`.

## Audience data gap

Contact ids **3–396** (394 of 856, 46%) were bulk-imported on **2026-10-14 11:32:41** during the
Resend cutover. They carry only `EXT_ID` + `SUBJECT` and **no `FIRSTNAME`**, and they are the only
cohort also sitting in list 4 "Resend Contact". Ids **397+** were created by the 2026-10-21 sync
(`9c4fd21`) and do have `FIRSTNAME`/`LASTNAME`. The legacy EXT_IDs are UUIDv7 (`01a1...`), the new
ones are Convex Crockford ids (`ks74...`), so the Oct 21 "upsert missing contacts" run never
touched the legacy rows — their names are still only in Poscal, never in Brevo.

Consequence: a bare `{{contact.FIRSTNAME}}` renders empty for 394 people, so the greeting would read
`Hi ,`. As of 2026-12-13 the draft therefore contains **no merge tags at all** — the greeting is a
static `Hi there,` for every recipient.

A `{% if contact.FIRSTNAME %}…{% else %}…{% endif %}` fallback (the same logic as
`convex/lib/welcomeEmailCopy.ts:55`) was tried first and appeared in the preview as **literal text**,
so it was removed. Brevo infers whether to apply its template language from the campaign's fields, and
an API-created `type:"classic"` campaign is not guaranteed to be in that mode; the only way to prove it
is a real render.

To bring names back without risking a literal tag in an inbox: run
`email_campaign_management_send_test_email` with a variant containing `{{contact.FIRSTNAME}}` and check
the delivered HTML. If it resolves, personalise only **batches 4–5** (ids 519–859), which lie entirely
above the 397 name boundary; batch 3 straddles it (347–518) and batches 1–2 have no names at all.
Backfilling `FIRSTNAME` for ids 3–396 from `profiles` would remove the split altogether.

## How the batches were built

Kept for reference — this is already done, do not repeat it (re-running would double-send).

1. Confirmed the id span with single-record probes instead of paging all 856 contacts:
   `contact_import_export_get_contacts_from_list` `{ listId: 2, sort: "asc", limit: 1, offset: N }`.
2. Split ids 3–859 (minus 857) into 172/172/172/172/168 and asserted the union is 856 unique with zero
   overlap before writing anything.
3. `lists_add_contact_to_list` `{ listId: <batch>, ids: [...] }` — **max 150 ids per call**, so each
   batch took two calls. All 856 returned `failure: []`.
4. Uploaded the banner to Brevo Media from its raw GitHub URL (see the blockers section) and recorded the
   returned `img.mailinblue.com` URL for use in the body.
5. `email_campaign_management_create_email_campaign` for campaign 6 — deliberately **without** `toField`
   or `attachmentUrl`, which is what keeps it clean. Sender `{"name":"Poscal","id":2}`, `replyTo`,
   `previewText`, `header`/`footer` as `[DEFAULT_HEADER]`/`[DEFAULT_FOOTER]`, `mirrorActive: true`,
   `recipients: { listIds: [6] }`.
6. `email_campaign_management_update_campaign_status` `{ campaignId: 6, status: "replicate" }` ×4 →
   campaigns 7–10, each landing as a `draft` with `recipients.lists: []` and the name suffixed `_copy`.
7. `email_campaign_management_update_email_campaign` per campaign with
   `recipients: { listIds: [<batch list>] }` — note the key is **`listIds`**, not `listInclude`; the
   latter fails with `missing_parameter: Either the listIds or segmentIds are mandatory`.
8. Same call sets `scheduledAt` as UTC (`YYYY-MM-DDTHH:mm:ss.SSSZ`); it reads back in the account
   timezone. A successfully scheduled campaign reports status **`queued`**, not `scheduled` — and
   `get_email_campaigns` rejects `status: "scheduled"` as a filter value, so confirm with
   `{ status: "queued" }` and check the returned ids and `count`.
9. `email_campaign_management_update_campaign_status` `{ status: "suspended" }` on the first attempt
   (1–5). Deleting them is refused once a campaign has been scheduled, so they stay as suspended records.

## Post-send checks

- **Errors must be 0.** The Oct 14–19 2026 incident produced 79 `error` events, all one cause:
  an unvalidated sender. If a batch shows errors, stop and read
  `campaign_analytics_get_email_event_report` `{ event: "error" }` before sending again.
- Watch for `429`/`402` in the same window — that is the daily quota, not a content problem.
- New signups during the campaign window still receive their own welcome/verification email;
  they are not double-messaged unless they also sit in list 2 before their batch runs.

## Blockers to clear before Monday 11:00 WAT

All three send-blocking defects were cleared on 2026-12-13; what remains is optional verification.

- [x] **Header image is reachable.** `public/email/poscal-relaunch-banner.jpg` was never deployed, so its
      `poscalfx.com` URL fell through to the SPA's `200 text/html` (2779 bytes, same md5 as a nonexistent
      control path) and rendered as a broken image. Fixed without a production deploy: the file is
      committed on `feat/ui-rebuild` (public repo, so
      `https://raw.githubusercontent.com/Ashnagdarc/Poscal/feat/ui-rebuild/public/email/poscal-relaunch-banner.jpg`
      serves `image/jpeg`), and that URL was fed to
      `email_campaign_management_upload_image_to_gallery`, which copied it into Brevo Media as
      `https://img.mailinblue.com/12414471/images/rnb/original/6b1eae7083e6894c17156386.jpg`. Campaigns
      6–10 reference the **Brevo** URL, so the email no longer depends on the branch surviving. The
      gallery tool does work programmatically after all — it just needs a fetchable URL, not a file.
      Committing the asset to `main` and deploying is still worth doing so future emails can use
      `poscalfx.com` directly.
- [x] **Email asset URLs use the apex host, not `www`.** `https://www.poscalfx.com/…` answers
      `301 → https://poscalfx.com/…`. Browsers follow that, but Outlook and several image proxies will not
      fetch a redirecting image.
- [x] **`toField` is empty** on campaigns 6–10 — see
      [The two first-attempt defects](#the-two-first-attempt-defects-and-how-they-were-cleared).
- [x] **No attachment** on campaigns 6–10 — same section. The 2.3 MB file remains only on the suspended
      1–5, which never send.
- [x] Test send reviewed in a real inbox — `email_campaign_management_send_test_email` `{ campaignId: 6,
      emailTo: ["poscalfx@gmail.com"] }` on 2026-12-13, and the operator confirmed the banner **renders**.
      So Brevo's `content-type: binary/octet-stream` on Media URLs is not a problem in practice; no need to
      repoint the campaigns at the raw-GitHub URL. The endpoint documents its own cap of 50 test emails per
      day; whether those also draw on the 300/day send quota was not measured.
- [ ] Convex functions redeployed so `sendBrevoEmail` logs the provider response body
      (`convex/lib/brevoEmail.ts:90`), which is what made the October failure take six days. Not a
      campaign blocker: this affects transactional mail, not the campaign sends.
