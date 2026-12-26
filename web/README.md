# web — Finance Tracker PWA

A single-user PWA for the phone. Use it to sort HDFC payments, add cash spends, track a monthly budget and see who owes you money.
Built with Vite, React 19, TypeScript, Tailwind v4 and vite-plugin-pwa. It talks straight to Supabase; there is no API server.
Hosted on Vercel and installed to the iPhone home screen.

Why things are the way they are: [`../docs/decisions.md`](../docs/decisions.md). Look and feel: [`../DESIGN.md`](../DESIGN.md), [`../PRODUCT.md`](../PRODUCT.md).

## Quick start

```sh
cd web
npm install
cp .env.example .env.local   # fill in the publishable key (Supabase → Project Settings → API)
npm run dev                  # http://localhost:5173, sign in with the owner email + password
```

No sign-in, synthetic data (for screenshots / UI work):

```sh
npx vite --config vite.demo.config.ts     # add #login to the URL to see the login screen; ?slow and ?fail also work
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with HMR |
| `npm run build` | `tsc -b` type-check, then `vite build` → `dist/` (app + `sw.js` + manifest) |
| `npm run preview` | Serves `dist/` locally. Use this to test the service worker and install. |
| `npm run lint` | oxlint (`.oxlintrc.json`: react, typescript, oxc plugins) |
| `npx vitest run` | Unit tests in `src/lib/*.test.ts`. There is no `test` script; vitest finds the tests without config. |
| `npx vite --config vite.demo.config.ts` | Demo mode, see below |
| `npx pwa-assets-generator` | Regenerates the icons in `public/` from `public/logo.svg` (`pwa-assets.config.ts`) |

## Environment

| Var | Where | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local`, Vercel prod env | `https://nvwxqmykyotmwfsdvvim.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `.env.local`, Vercel prod env | Browser-safe; RLS restricts every table to the owner |

Never put the service-role key here. `VITE_*` vars are baked into the bundle at build time, so a change only takes effect after a rebuild and redeploy.

## Deploy

The code is on GitHub, but there is no CI: pushing doesn't deploy. The `web` folder is linked to Vercel project `web` through `.vercel/project.json`, which is gitignored.

```sh
cd web
npx vercel --prod     # Vercel runs `npm run build` and serves dist/
```

Production: https://web-sigma-ten-92.vercel.app. After a deploy the installed app needs two opens: the first
still runs the old build while the new service worker installs, the second runs the new one. Nothing reloads the page by itself.

Backend changes (migrations, the `ingest` Edge Function) deploy separately; see the root [`README.md`](../README.md).

## Layout

```
web/
├─ index.html              iOS PWA meta (standalone, black-translucent status bar, theme #1A1512)
├─ vercel.json             Long-lived immutable caching for the hashed files under /assets/
├─ vite.config.ts          React + Tailwind + VitePWA (manifest, Workbox generateSW, imports push-sw.js)
├─ vite.demo.config.ts     Dev-only: aliases lib/supabase → demo/fake-supabase.ts
├─ pwa-assets.config.ts    Icon generation from public/logo.svg
├─ demo/fake-supabase.ts   In-memory query-builder stand-in with synthetic rows
├─ public/
│  ├─ push-sw.js           push + notificationclick handlers, imported into the Workbox SW
│  └─ *.png, favicon.ico   generated icons
└─ src/
   ├─ main.tsx             React root
   ├─ App.tsx              auth gate → Shell (4 tabs, toast, Add cash overlay)
   ├─ index.css            Tailwind @theme tokens (colours, fonts) + base styles
   ├─ screens/             one per tab, plus Login and AddCash
   ├─ components/          sheets, rows, ticket grid, icons
   └─ lib/                 data access + pure logic (the tested part)
```

## How it fits together

### App shell (`src/App.tsx`)

1. With saved data the `Shell` shows at once, before the session check. Without it, a skeleton frame shows until `getSession()` answers.
   `Login` appears only when there is definitely no session: offline, auth-js reports "no session" with a retryable error, and that is ignored.
2. `Shell` loads reference data (`loadRefs`: categories + accounts) and passes it down as props. The Inbox mounts before it arrives, so their loads run side by side. No global store, no router.
3. Tabs are plain state: **Inbox · Budget · Who owes me · Transactions**. A URL hash (`#budget`, `#owed`, `#list`, `#add`) only picks
   the screen that opens first. The standalone PWA has no back button, so there is no routing to support.
4. `AddCash` is a full-screen overlay. Saving refreshes what's on screen in place; going back requests nothing.
5. Toasts: `notify(msg)` shows one for 2.6 s.

### Screens

| Screen | Data (from `lib/db.ts`) | Notes |
|---|---|---|
| `Login` | `supabase.auth.signInWithPassword` | Password, not magic link (iOS PWA storage, see decisions M3) |
| `Inbox` | `loadInbox` → `inboxView` | Today's ledger + "Left from <day>" pending groups; opens `SortSheet`, `EditSheet`; shows `BudgetLine`, `ReminderPrompt` |
| `AddCash` | `addCash` | Keypad (`keypad`/`toPaise`) → category ticket → optional note/split. Saved as confirmed. |
| `Budget` | `loadBudget` → `budgetView` | Month nav, projection, run-out date, category bars; edit via `BudgetSheet` → `saveBudget`; Subscriptions list (`nextDue`, `subsPerMonth`) edited via `SubscriptionSheet` → `saveSub` |
| `Owed` | `loadOwedData`, `settleOwed`, `addDebt` | Manual: open debts by person (`openByPerson`); name a split via `AssignSheet` → `setSplit`; add/edit by hand via `DebtSheet`; "Paid back" (all or part) via `PaybackSheet` → `settle_debt`; "Reopen" undoes it (`reopenDebt`) |
| `Transactions` | `loadTxns`, `loadUnreadable` | One IST month, or search across all months; category/account filters; Spent per month and per day; bank emails that couldn't be read; sign out |

### Components

| Component | Role |
|---|---|
| `SortSheet` | Full-screen queue that shows one paper stub at a time: pick a ticket, punch, move to the next. Has Note, Split, Transfer and "Always for this payee", and marks the category this payee got last time. The next payment appears without waiting for the save; a failed one comes back. Money in is sorted like any payment; nothing links it to a debt. |
| `EditSheet` | Edit a tracked transaction (amount, payee, category, account, time, note, split) or delete a duplicate (two taps) |
| `AssignSheet` | Name who owes what on a split transaction; equal-split helper |
| `DebtSheet` | Add, edit or delete a debt not tied to a payment |
| `PaybackSheet` | Mark all or part of one debt paid back |
| `BudgetSheet` | Monthly total + per-category limits |
| `UnreadableSheet` | Bank emails the parser couldn't turn into payments, read-only |
| `LoadError` | A failed load's message with Retry |
| `BudgetLine` | One-line Inbox warning when the month is projected over budget or a category passes 80% |
| `ReminderPrompt` | "Turn on" for the 10 pm push (`needsPush` / `enablePush`) |
| `TicketGrid` | Category picker as coloured fare tickets (`ticketColor`) |
| `TxnRow`, `Amount`, `Icons` | Presentational |

### `src/lib`

| File | Contents | Tested |
|---|---|---|
| `supabase.ts` | The one client (persisted, auto-refreshed session) | — |
| `db.ts` | Row types (`Txn`, `Category`, `Account`, `Budget`) and every query/mutation. `must()` turns a Supabase error into a throw | partly |
| `cache.ts` | `useCached(key, loader, { persist })`: last-known data at once, then a refresh on mount, key change and resume. Persisted keys live in `localStorage` under `ft:v1:` | ✓ |
| `saves.ts` | Sorting saves still in flight, so rows don't flash back as unsorted and failures return to the queue | ✓ |
| `suggest.ts` | `lastCategory`: what a payee was filed as last time, same direction only | ✓ |
| `dates.ts` | IST helpers: `istDayKey`, `monthRange` (IST month → UTC range), labels, `<input>` conversion | ✓ |
| `money.ts` | Paise ↔ display (`formatINR`, `signedINR`, Indian grouping), keypad input, `toPaise` | ✓ |
| `inbox.ts` | `TRACK_FROM`, `isTracked`, `tone`, `inboxView` (today / leftovers / sort queue / day totals) | ✓ |
| `budget.ts` | `budgetView`: spent, pace, projection with subscriptions, run-out day, category warnings; `dayAllowance`, `dayRecap` (Inbox); `nextDue`, `subsPerMonth` | ✓ |
| `owed.ts` | `equalSplit`, `openByPerson`, `debtLabel`, `splitTag` (row tag) | ✓ |
| `push.ts` | VAPID public key, subscribe and save to `push_subscriptions` | — |
| `tickets.ts` | Category → ticket colour, account label, `isLent` | — |

## Rules the code relies on

- **Money is integer paise** end to end. `money.ts` only formats and parses; never use floats for amounts.
- **Time is IST** (fixed +05:30). Days and months are IST calendar days; queries convert with `istStart` / `monthRange`.
- **`TRACK_FROM = "2026-12-01"`** (`lib/inbox.ts`). Earlier rows are view-only: no sorting, editing, splitting, budget or reminders.
- **Spent** = debits minus credits whose category has `offsets_spent` (all but Income). Transfers never count, and `my_share_paise` is history only. One rule, `spentDelta` in `inbox.ts`, feeds every screen. Splits go through the `set_split` RPC, which rejects over-assigning.
- **Payee rules apply one way.** `payee_rules` is unique on payee + direction, so money in and money out from the same payee are filed separately.
- **Budget plan** for a month = latest `month_budgets` row on or before it + that month's `budgets` limits (carry-forward at read time).
- **Category colours live in the client** (`tickets.ts`), keyed by the seeded category name. A renamed or new category gets the neutral ticket.
- **Pace maths is duplicated** in `supabase/functions/ingest/remind.ts` for the push. Change both together.
- **Saved data is shown first, then always refreshed.** The phone keeps the last categories, accounts, Inbox, balances, debts, payee history, and the current month's budget and transactions, unencrypted. Sign-out wipes it. Email text is never saved. If a cached shape changes, bump the version in `cache.ts`'s `PREFIX`.
- `db.ts` writes throw on error, and the screen shows a message or rolls back.

## Database tables the app touches

`categories`, `accounts` (read) · `transactions` (read/write) · `payee_rules` (upsert from "Always") · `raw_emails` (read) · `account_balances` (read/insert) · `owed` (read/write) ·
`set_split()`, `settle_debt()`, `mark_transfer()` RPCs · `month_budgets`, `budgets` (budget plan) · `subscriptions` (read, projection) · `push_subscriptions` (upsert).
All are owner-only via RLS (`is_owner()`); `anon` has no grants. Schema: `../supabase/migrations/`.

## PWA and push

- `vite-plugin-pwa` generates `dist/sw.js` (Workbox precache, about 660 KiB, including the latin and latin-ext fonts) and `manifest.webmanifest` from `vite.config.ts`.
- `public/push-sw.js` is pulled into that worker via `workbox.importScripts`. iOS requires every push to show a notification.
- The push itself is sent by the `ingest` Edge Function, triggered by the first Apps Script run after 22:00 IST.
- On iOS, push works only in the home-screen app, and permission can only be requested from a tap (`enablePush`).
  The app re-saves the subscription on every open in case the endpoint rotated.
- The service worker and push don't run under `npm run dev`. Test them with `npm run build && npm run preview` or on the deployed URL.

## Demo mode

`vite.demo.config.ts` aliases any `./supabase` or `../lib/supabase` import to `demo/fake-supabase.ts`. That file holds an in-memory table set,
a small query builder and a session that is always signed in. Today's rows are generated relative to the current IST date.
Writes work and last until reload. `?slow`, `?fail`, `?expired` and `?quiet` simulate bad networks and quiet days, and `window.__demo` changes them live
and logs every request; the header of `demo/fake-supabase.ts` lists them all.
Demo mode is never part of `npm run build`. If you add a new query shape (a new filter method) or RPC, add it to the fake too or demo mode breaks.

## Gotchas

- `typescript ~7.0` (native compiler): `tsc -b` uses `tsconfig.app.json` (src) and `tsconfig.node.json` (configs).
- `index.css` uses Tailwind v4 `@theme`; tokens are classes (`bg-satchel`, `text-out`, `font-num`). No `tailwind.config.js`.
- Safe areas: the shell pads with `env(safe-area-inset-*)`; keep bottom UI above the 64 px tab bar.
- Search strips `" \ , ( )` before building the PostgREST `or()` filter, so user input can't break the query.
