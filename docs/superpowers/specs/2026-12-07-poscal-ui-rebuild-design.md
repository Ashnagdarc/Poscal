# Poscal UI rebuild — design

Status: approved design, 2026-12-07. Frontend-led visual rebuild with one additive
backend field and one additive bounded query. Nothing here is deployed until it is
explicitly asked for.

## Goal

Rebuild Poscal's visual language to match the supplied reference (three iPhone
screens: a trading summary, a trade journal, a performance view). The reference is a
style source, not a new product structure — with one exception, agreed on 2026-12-08:
reference screen 1 became a real Home tab rather than being folded into Calculate.

## Decisions locked during brainstorming

| Question | Decision |
| --- | --- |
| Navigation | 5 tabs — Home / Calculate / Calendar / Journal / Settings. Home is `/`, the calculator moved to `/calculator`. |
| Reference screen 1 (Home summary) | Its own page: `src/pages/Home.tsx` plus `src/components/home/HomeSummary.tsx`. |
| Signed-out visitors | Land on Home, which shows a sign-in prompt and the public calculator tile. Home and Calculate are the two tabs open to guests. |
| iOS preview | Safari inside the iOS Simulator pointed at the Vite dev server. No Capacitor, no native shell. |
| Dark mode | Keep it. Re-derive the dark token set from the new palette so the existing Settings toggle keeps working. |
| Monthly goal | Build it properly against live data, including a way to set it. |
| Approach | Token-first, then primitives, then shared shells, then screens. |
| Monthly P&L sourcing | Bounded 6-month server query plus client cache. No maintained monthly-stats table. |

## 1. Visual system

### Palette

Values were sampled from the reference PNG rather than eyeballed. The dominant upper
field of the reference measures `#ECE9EF`; ink surfaces measure `#172521`, `#14211E`
and `#1D2926`; the hero mint measures `#65EFC9`.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--background` | `#E9E6EC` | `#101614` | page field |
| `--foreground` | `#16231F` | `#E9E6EC` | primary text |
| `--card` | `#EFECF2` | `#172521` | tiles — lifted ~2% off the field, no border |
| `--ink-surface` (new) | `#16231F` | `#1D2926` | dark hero cards |
| `--mint` (new) | `#65EFC9` | `#65EFC9` | primary accent: hero cards, progress fill, current-period bar |
| `--mint-soft` (new) | `#B7E4D7` | `#1E4B40` | chart area gradient, ghost-bar fill |
| `--brand` | `#228176` (unchanged) | `#33A396` (unchanged) | chart lines, links, focus ring |
| `--muted-foreground` | `#5C6B66` | `#8FA09A` | labels, secondary lines |
| `--border` | `#CDD4D2` | `#26332E` | hairlines only |
| `--ring` | `#228176` | `#33A396` | focus |

Radii: `--radius` moves to `1.25rem` base, hero cards `1.75rem`, pills fully round.
Shadows become soft and wide with low contrast, because on a light field the shadow —
not a border — is what separates a card from the page.

Files: `src/index.css` — light tokens in the `:root` block at lines 27–65, dark tokens
in the `.dark` block at lines 67–98 — and `tailwind.config.ts` (colors 20–58, radii
59–66, shadows 67–70).

### Brand consequence

This is the one change with product-level, not just code-level, effect. It moves the
brand **surface** from the current warm off-white (`--background: 40 20% 98%`, about
`#FAFAF9`) to lavender-grey `#E9E6EC`, and promotes spring mint `#65EFC9` above teal
(`--brand: 173 58% 32%`, about `#228176`) as the dominant accent. Teal remains the data
and interaction colour, so the identity survives.

There is no brand-kit document in this repository and no named `--poscal-*` colour
tokens — the brand exists only as the HSL values above. So "updating the brand" here
means two concrete things:

- `index.html:7` sets `theme-color` to `#ffffff`, and `vite.config.ts:30-31` set the PWA
  manifest `theme_color` and `background_color` to `#ffffff`. Both must move to the new
  field colour, or the browser chrome and the installed-app splash screen stay white
  while the app itself goes lavender-grey.
- The palette table above becomes the reference record for the brand, since nothing else
  in the repo currently documents it.

### Typography

Keep the existing pairing — DM Sans for body, Syne for display (`src/index.css:7-19`,
`src/lib/fonts.ts`). Syne already reads like the reference's display face, so no new
font is introduced and the `data-font` admin switch keeps working.

Additions: `-0.02em` tracking on display sizes; tabular figures on every numeral,
including the calculator readout and all money; an italic display accent for the
greeting's emphasised word, matching the reference.

### New primitives

None of these exist today. They live in `src/components/ui/` (generic) and
`src/components/poscal/` (brand-specific), and are built and tested in isolation
before any screen consumes them.

| Primitive | Purpose |
| --- | --- |
| `MetricCard` | label / large value / ↗ chip, optional target route. The most reused element in the reference. |
| `ArrowChip` | circular ↗ affordance, `#E7EDE8` fill on light. |
| `PillGroup` | segmented range control with an ink active pill. |
| `ValuePill` | two variants — dashed outline (start) and filled ink (current). |
| `HeroCard` | `tone="mint"` and `tone="ink"`, both carrying the ring watermark. |
| `RingWatermark` | concentric-ring background, generated from card geometry rather than hand-placed. |
| `HatchFill` | diagonal-stripe SVG pattern for goal remainder and ghost bars. |
| `GhostBarChart` | outlined hatched bars, one solid ink bar for the current period. |
| `AreaTrend` | mint stroke, gradient area, focus dot with vertical rule. |
| `SectionLabel` | small muted label. |

## 2. Screens and data mapping

### Shared shells

Both restyled, neither re-routed.

- `src/components/PageHeader.tsx` (component at line 15). The reference has two header
  modes: the summary mode (avatar plus calendar and bell circles) and the inner-screen
  mode (back arrow, title, menu circle). Both already fit the existing `leading` and
  `actions` slots, so no props are added. An earlier draft of this section named
  `chrome`, `back` and `chromeEnd` props that do not exist anywhere in the tree.
- `src/components/BottomNav.tsx` (`navItems` at line 23, component at line 82). Five
  items: Home (`/`), Calculate (`/calculator`), Calendar, Journal, Settings. Guests get
  Home and Calculate; the other three route through sign-in. New visual language: icon
  plus label, active item in mint, sitting flush on the field instead of inside the
  current bordered pill container. The sliding pill motion is replaced by the
  reference's simpler active tint.

### Home and Calculate — `src/pages/Home.tsx`, `src/components/Calculator.tsx`

The summary from reference screen 1 is Home's whole content; the calculator keeps its
own page and its result-first hero.

Home is the reference's two tones: a light field that fades into a mint wash and closes
with large bottom corners, sitting on an ink page that carries the shortcut tiles.

- Chrome is the reference's, not `PageHeader`: avatar at the left, calendar and bell
  circles at the right, no title text — the greeting is the page's `h1`. The bell only
  appears when signed in, because `/notifications` is protected. It reaches
  `HomeSummary` as a `chrome` prop so the field can wrap it; a `<header>` may not sit
  inside the page's `<main>`.
- Greeting, avatar and sign-in buttons. First name uses the idiom already at
  `src/components/ProCheckout.tsx:162` (`full_name` split, trimmed, capped).
- `GhostBarChart` of six fixed monthly windows, newest at the right. Month labels live
  **inside** the capsules (light ink on the filled bar, dark ink elsewhere) rather than in
  a row underneath, and a month with no P&L keeps a short stub so the series still reads as
  six columns. The newest capsule is always solid ink so the current month is findable even
  when nothing has closed; the mint cap only appears once that month has a value. The zero
  rule is hidden when nothing is negative.
- Current-month net profit plus the delta against last month, baseline-aligned on the
  same row.
- Monthly goal bar on the ink page: mint fill, a knob on the boundary, the remainder left
  striped, then the goal amount and what is still owed. Tapping it opens an inline editor.
  **The goal lives on the device** (`localStorage.monthlyGoalAmount`), like
  `preferredTimezone`, because no deployed backend field exists for it. Syncing it means
  adding `monthlyGoalAmount` to `profiles`, accepting it in
  `profiles.updateViewerPreferences`, and shipping a Convex deploy — out of scope here.
  Until then a goal set on one device is invisible on another.
- Two `MetricCard`s on the ink page (`tone="ink"`): Position size (routes to
  `/calculator`) and Journal (routes to `/journal` with a live trade count, falling
  back to an action label whenever the window has profit but no count to show). On ink
  the tile carries a bare `ArrowUpRight` instead of the filled `ArrowChip`, and the value
  drops to the bottom of the tile. The reference shows no window label under the count, so
  none is drawn.
- States with no numbers: signed out, no account yet, and no closed trades each show
  one quiet prompt card instead of a chart of zeros.
- The bottom nav follows the page under it: ink on Home, whose whole page is ink, light
  everywhere else. Its tabs stay the agreed Home / Calculate / Calendar / Journal /
  Settings, not the mockup's Home / Size / Journal / Stats / Calendar.
- The calculator itself is restyled onto `HeroCard`, `PillGroup` and `MetricCard`. Its
  behaviour — state model, pips and price modes, broker profile resolution, numpad,
  currency grid, stop-loss sheets — is untouched.

Live data already exists for all of this: `journalTradeStats` carries `closedTrades`
(schema line 313), `wins`/`losses` (316–317), `grossProfit` (320) and `totalPnl` (319).
Average per trade is `totalPnl / closedTrades`.

### Journal — `src/pages/Journal.tsx`

Reference screen 2. `MetricCard` pair for closed trades and win rate; `HeroCard tone="mint"`
for gross profit with winning-trade count and month; `HeroCard tone="ink"` for net profit
with the loss line and losing-trade count; an `ArrowChip` bridging the two hero cards.
The existing Today / Trades / Notebook switch becomes `PillGroup`.

### Performance — `src/components/journal/JournalAnalyticsTabs.tsx`

Reference screen 3. The existing Overview / Insights / Charts tabs stay; the reference's
6mo / Month / Week / Day control becomes a `PillGroup` range filter **within** Overview.
`ValuePill` pair for start balance (dashed) to current equity (ink), fed by
`computeEquityCurve` (`src/lib/journalAnalytics.ts:455`). The existing chart is
`CumulativePnlAreaChart` (`JournalAnalyticsTabs.tsx:260`), which renders
`EChartsAreaChart` at lines 337–358 and is mounted at line 829. `AreaTrend` is
introduced alongside it and becomes the default only after it is screenshotted and
reviewed. Three `MetricCard` rows for net profit, average per trade and closed trades.

### Calendar and Settings

`src/pages/News.tsx` (mounted at `/calendar`) and `src/pages/Settings.tsx` are restyled
onto the same tokens and primitives with no structural change. Done on 2026-12-08.

- Surfaces move to the card recipe (`bg-card shadow-soft rounded-[1.75rem]`): the
  featured release, the three day tiles, and every Settings group and the account hero.
  The old `bg-secondary` plus hairline border read as a dent in the field rather than a
  panel on it.
- Segmented controls take the reference's active-pill shape — `rounded-full` track, ink
  active pill. Settings' four risk presets became a real `PillGroup`; the day and impact
  filters keep their markup (both carry counts that `PillOption` cannot hold) and take
  the same classes.
- Active fills use `bg-primary text-primary-foreground`, not `bg-ink-surface`. In light
  mode the two are the same colour, but `--ink-surface` and `--secondary`/`--card` are
  identical in dark, so an ink active pill would vanish into its own track.
- Section headings drop uppercase tracking for the `SectionLabel` type recipe. They stay
  `h2` elements — `SectionLabel` renders a `p`, which cannot sit inside a heading.
- The calendar's impact dots no longer use `bg-amber-500`/`bg-sky-500`. Medium impact and
  market holidays have no semantic equivalent, and folding them into teal or grey would
  collapse a three-level severity scale, so `--impact-medium` and `--impact-holiday` were
  added to both themes. The Support row's `text-blue-500` icon lost its colour override
  instead, matching the neutral rows beside it.

`PillGroup`, `ValuePill` and `GhostBarChart` still fill with `--ink-surface` and have the
same dark-mode collision described above. They are shared primitives, so they are a
step 10 change rather than part of this screen pass.

### Remaining pages

The other ~19 routes — auth, Pro checkout, admin — inherit the new tokens automatically
because the codebase is largely token-driven. Only six non-test files in `src/` contain
hardcoded 6-digit hex at all:

- `src/components/journal/JournalAnalyticsTabs.tsx`
- `src/components/journal/TradingGrowthChart.tsx`
- `src/components/PushEnablePrompt.tsx`
- `src/components/ui/returns-calendar.tsx`
- `src/components/UserAvatar.tsx`
- `src/lib/journalImages.ts`

Four of the six are in scope for this rebuild anyway. `journalImages.ts` is not a
styling file and is left alone.

## 3. Monthly goal

### Schema

Add `monthlyGoalAmount: nullableNumber` to `tradingAccounts` at
`convex/schema.ts:132`, next to `balance` (line 138) and `startingBalance` (line 139).
Nullable means no backfill, no migration, and existing accounts are unaffected.

The field belongs on the account rather than the profile because
`tradingAccounts.currency` (line 137) is the currency that P&L is computed in, and
`src/contexts/JournalContext.tsx:120-125` already syncs `CurrencyContext` to the active
journal. Storing the goal on the account means it is automatically in the same currency
as the number it is compared against, so no currency snapshot or conversion is needed.

### Setting the goal

In the account editor, beside balance and currency — where the number semantically
belongs and where a user would look for it. Not a new settings screen.

### Monthly series

New query `journalCalendar.getMonthlySeries({ journalId, months })` returning
`{ key, label, netPnl, closedTrades }[]` for the last six months in one round trip.
It reuses the `dateKey` range logic already in `getMonth`
(`convex/journalCalendar.ts:137`) but groups one level up, from days to months.

Cached through TanStack Query so it is fetched once per app session rather than on
every render.

**Why not a maintained table.** `docs/BETA_ARCHITECTURE_RULES.md` §7 prefers bounded
daily/monthly summaries and §5 prefers totals maintained in the same transaction as
trade edits. The strictly compliant reading would add a `journalMonthlyStats` table
mirroring the `getForJournal` / `ensureForJournal` / `processBackfill` machinery at
`convex/journalTradeStats.ts:24,51,121`. That was considered and deliberately declined:
six months of one user's trades is a genuinely bounded read, the calendar screen
already pays an equivalent cost per month today, and a maintained table would add
write-path cost to every trade save in order to serve a read-only summary. The rules
also say to measure before selecting limits, so this stays a query until measured
volume argues otherwise. If any user's six-month scan proves expensive, promoting it to
a maintained table is a separate, follow-up decision.

### Derived values

- `progress = clamp(currentMonthNet / goal, 0, 1)`
- `remaining = goal − currentMonthNet`
- Month delta for the "vs Nov" line = `series[5].netPnl − series[4].netPnl`

### Edge cases

These are specified because the reference assumes a user with 24 trades and a set goal,
and neither assumption holds for every real user.

- **Goal unset** — the goal block hides entirely. No placeholder figure.
- **Negative month** — 0% mint fill, fully hatched track, shortfall phrased as behind
  goal in muted ink. The palette has no red for this and inventing one would fight the
  reference.
- **Zero trades** — the whole summary section collapses to a single quiet prompt to log
  a trade, rather than rendering a screen of zeros.
- **Fewer than six months of history** — bars render only for months that exist; no
  empty leading bars.

## 4. Preview and verification

### Simulator loop

Xcode 16.4 with the iOS 18.6 runtime is installed. An **iPhone 16 Pro** device already
exists (`A686798D-0AAD-4EED-8A2A-E1C04D8A3E2A`, currently Shutdown), so it is booted
rather than created. Run `npm run dev` (Vite on port 8080, `host: "::"`) and open Safari
in the simulator to `http://localhost:8080`. `localhost` is used rather than `127.0.0.1`
because this project has previously had dev pages fail to hydrate over `127.0.0.1`.

A freshly created simulator shows a Safari first-run sheet requiring one manual tap.
After that, Vite HMR reloads the simulator without further steps.

**Screenshot verification.** `xcrun simctl io booted screenshot` is captured and read
back at every step. Without this the work is being styled blind — passing typecheck and
tests is evidence of correctness, not of the UI looking right. This loop is the
acceptance mechanism for each build step.

### Testing

51 frontend test files exist and most assert logic rather than markup. Five do assert
on rendered text or classes and will need updating as their screens are touched:
`JournalAnalyticsTabs.test.tsx`, `ProCheckout.test.tsx`,
`SubscriptionContext.test.tsx`, `SkipLink.test.tsx`, `PushEnablePrompt.test.tsx`. These
are fixed per-screen as each screen is reached, not swept at the end.

New coverage:

- render tests for each primitive, covering both tones and states;
- unit tests for goal math across all four edge cases above;
- a `convex-test` for `getMonthlySeries` against a seeded journal, including a trade
  edited across a month boundary;
- the existing Playwright smoke spec stays green.

Gates run throughout: `npm run typecheck`, `npm run lint`, `npm run test`, and
`npm run gate:fx` if any instrument or calculation file is touched — which this design
does not expect.

### Deployment

Nothing is deployed by this work. The schema field and the new query stay local until
explicitly requested. A production push requires `POSCAL_PRODUCTION_APPROVAL` per
`AGENTS.md`, and the frozen self-hosted Convex VPS is never touched.

## 5. Build order

Each step is verified in the simulator before the next begins.

1. **Preview harness** — simulator booted, Safari on the dev server, screenshot loop
   proven. No visual change; this step exists so every later step can be checked.
2. **Token layer** — `src/index.css` and `tailwind.config.ts`. Highest blast radius, so
   it runs first and alone: the whole app shifts at once, then every screen is
   screenshotted and contrast regressions fixed.
3. **Primitives** — built and unit-tested in isolation.
4. **Shells** — `PageHeader`, `BottomNav`.
5. **Journal screen** — pure frontend, no new data, highest visual payoff. Deliberately
   before the goal work.
6. **Performance screen** — `AreaTrend` added alongside `CumulativePnlAreaChart`, then
   swapped in once reviewed.
7. **Goal backend** — schema field, `getMonthlySeries`, account-editor control, tests.
8. **Home summary and the 5-tab nav** — consumes steps 3–7, including all four edge
   cases. Home took its own tab on 2026-12-08, which also moved the calculator to
   `/calculator`.
9. **Calendar and Settings**.
10. **Consistency pass** — screenshot every route, replace the hardcoded hex in the
    four remaining in-scope files listed in §2, verify text contrast against the new
    field in both themes (including the `--ink-surface` active fills in `PillGroup`,
    `ValuePill` and `GhostBarChart` that vanish against dark `--secondary`/`--card`),
    and update `index.html:7` and `vite.config.ts:30-31` theme colours.

Steps 5 and 8 change what you see the most, so they get explicit screenshot checkpoints.

Steps 7 and 8 are separable from the rest. Steps 1–6 and 9–10 deliver the complete new
look using only data that already exists; the monthly goal is the sole piece requiring
backend work, and it can be deferred or split into its own spec and plan without
blocking the visual rebuild.

## 6. Out of scope

- Navigation or route changes of any kind.
- A Home tab or a Stats tab.
- Capacitor or any native iOS target.
- PWA standalone mode in the simulator.
- New fonts.
- Changes to trading maths, broker profiles, instrument catalogues or FX rates.
- Offline-sync behaviour changes; the goal edit routes through the existing account
  mutation path so it behaves like every other account field.
- Backend deploy.

## 7. Risks

| Risk | Mitigation |
| --- | --- |
| Token change shifts ~140 files at once and breaks contrast somewhere unvisited. | Step 2 runs alone, with a screenshot sweep of every route before any further work. |
| `AreaTrend` loses affordances the current chart has. | `CumulativePnlAreaChart` already ships a frosted-glass tooltip and a ping-style active dot (lines 349 and 356), so `AreaTrend` must match both before the swap. The old wrapper is only deleted after the replacement is screenshotted and reviewed; the `@evilcharts` components stay in the tree until then. |
| 292 existing arbitrary Tailwind values mean some spacing and type sizes will not move with the tokens. | Handled screen by screen in steps 5–9, not by a global find-replace. |
| Goal semantics differ per account, and the active account can change mid-session. | Goal reads from the active journal, and the summary re-derives when `activeJournalId` changes. |
| Reference assumes a funded, active account. | Edge cases in §3 specify the unset, negative, zero-trade and short-history states explicitly. |

## 8. Note on citation reliability

The initial automated codebase survey for this design reported file contents that do not
match the repository: a `Brand Kit v2` block of `--poscal-*` hex tokens in
`src/index.css`, `#FBFAF9` as the `theme-color` in `index.html` and in the PWA manifest,
and line numbers for `PageHeader` and `BottomNav` that were off by 80+ lines. `git status`
confirms none of those files were modified, so the report was simply wrong.

Most paths and line numbers in this spec were re-checked directly against the working
tree. That re-check was not exhaustive: the `chrome`/`back`/`chromeEnd` prop names in §2
survived it and were wrong, and were caught only when step 4 came to use them. Treat any
identifier in this document as unverified until grepped. Anyone re-deriving these citations should treat the
survey tool's output as unverified until confirmed.

## 9. Build notes

### Step 2 — token layer

The sweep found two contrast regressions caused by the shift, both fixed in the same
commit: the hero card's labels were 60%-opacity text on ink, which reads as mud at the
new field lightness, and `theme-color` was still `#ffffff`, leaving white browser chrome
over a lavender-grey app. `theme-color` now tracks the `dark` class at boot and on
toggle through `src/lib/theme.ts` rather than being set once.

One token was added beyond the §1 table: `--chip` / `--chip-foreground`, because the
`ArrowChip` fill of `#E7EDE8` had no variable to hold it and the rebuild is meant to stay
token-driven.

### Step 3 — primitives

`HatchFill` ships as a CSS overlay component, not the SVG `<pattern>` the §1 table
implies. Both of its named consumers — the ghost bars and the goal remainder — are
div-based, so an SVG-only pattern would have had no caller. `GhostBarChart` is likewise
div-based so it scales with the container without a `ResizeObserver`.

### Backend reachability

`.env.local` still pointed `VITE_CONVEX_URL` at `https://convex.poscalfx.com`, the frozen
self-hosted VPS, which now returns 502. That is the state the 2026-12-07 cutover was
supposed to retire, and it meant the dev client could not reach any backend: every
protected route fell through to a "can't reach the server" sign-in. It now points at
`tangible-cricket-414.eu-west-1.convex.cloud`, the deployment `AGENTS.md` names.

Staging is also unreachable and `.env.staging.local` does not exist locally, so the only
live backend is production cloud. Two consequences for this rebuild: no mutation is run
from the dev client while styling, and the Journal, Calendar, Settings and Profile
screens can only be screenshotted after the account holder signs in themselves in the
simulator.

### Test suite

`convex/journalScaling.test.ts` and `src/MaintenanceApp.test.tsx` intermittently exceed
the 5s default when the whole suite runs in parallel, and both pass in isolation. They
are pre-existing timing flakes; neither asserts on markup the rebuild touches.

### Step 4 — shells

`BottomNav` loses its bordered inner container, its `border-t` and the sliding
`motion.div` pill. The active item is now a mint wash — `bg-mint/25` with
`text-mint-foreground` — because mint as a text colour on the lavender-grey field is
unreadable, so the accent has to live in the surface. Routes, the four labels and the
guest-lock behaviour are unchanged.

`PageHeader` only drops `truncate` from the title, so a two-line greeting can wrap, and
moves to the `-0.02em` tracking §1 specifies.

### Step 5 — Journal

The Today section now opens with a `MetricCard` pair (closed trades, win rate), then a
mint `HeroCard` for gross profit and an ink `HeroCard` for net profit, bridged by an
`ArrowChip` pinned to the seam. The Today / Trades / Notebook grid became a `PillGroup`.

The summary hides entirely when the journal has no closed trades, so a new journal does
not render a screen of zeros. Win rate uses the existing `closedWithPnl` denominator, not
`closedTrades`, so breakeven and unpriced trades do not distort it.
