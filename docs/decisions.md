# Decisions

Newest at the bottom. Each entry: what, why, cost.

## 2026-12-01 — M1

**D1. Ingest logic = Edge Function parses (TS), one Postgres function `ingest_email(...)` does the rest.**
Raw upsert, cutoff, account lookup, dedupe, payee rules, insert and mandate linking all run in one DB transaction.
Why: atomic, so overlapping Apps Script runs or retries can't double-insert; reparse reuses the same call.
Cost: logic split across TS (parsing) and SQL (state).

**D2. Tests run on PGlite (Postgres in WASM) inside `deno test`. No Docker.**
The test prelude stubs `auth.users`, `auth.uid()` and the `anon`/`authenticated`/`service_role` roles.
Cost: Supabase-specific behaviour beyond those stubs isn't covered; verify on the real project in M2.
Run: `cd supabase/functions/ingest && deno task test`.

**D3. RLS = single owner, no `user_id` columns.**
`app_owner` holds one auth uid; every table's policy is `using ((select is_owner()))`. `anon` has no table grants.
After your first magic-link login, run once in the SQL editor:
`insert into app_owner select id from auth.users where email = '<your email>';`
Public signups must be disabled in Supabase Auth settings (pending your OK before changing).

**D4. T3/T4 can arrive in either order; linking works both ways.**
T4 upserts the subscription and links the T3 if present. A new T3 claims a subscription with the same
card + amount + `last_charged` that has no linked charge that day.

**D5. Schema changes vs the brief.**
- `transactions.is_subscription` → `transactions.subscription_id` (FK). Subscription ⇔ `subscription_id is not null`. One source of truth.
- `subscriptions.account_id` added: needed to match a T3 to its mandate by card.
- `app_owner` table added (D3).
- `raw_emails.id` (bigint) is the PK; `gmail_id` stays unique.
- Enum-like columns use `text + check` instead of Postgres enums: easier to extend with new templates/statuses.
- Seeds live in the migration (not `seed.sql`, which only runs locally) so production gets categories/accounts.
- Seeded accounts have no last4. The first email for a type claims it; a new last4 creates "HDFC Credit Card ••1234".
- `my_share_paise` defaults to `amount_paise` via a BEFORE INSERT trigger (Postgres can't default to another column).

**Defaults (no option offered).**
- Classification by body: each parser's regex is the classifier; first match wins. No match → `unparsed`.
- Bodies are normalised first: `|` removed, whitespace collapsed.
- Money: string → integer paise with integer math only (`toPaise`).
- T1/T2 have no time: `occurred_at = received_at`. T3 time is IST from the body.
- Payee rule: case-insensitive "payee contains match_text", longest match wins.
- Card dedupe: same account + amount + payee within ±2 min, serialized by an advisory lock.
- Emails received before 2026-11-01 00:00 IST → `ignored` (Gmail `after:` uses Pacific time).
- Parser crash → `parse_status='error'` + message, HTTP 200 (stored, not retried). DB failure → HTTP 500 → Apps Script retries.
- Reparse: `POST {"reparse": true}` with the secret re-runs `unparsed`/`error` emails (200 per call).
- `next_due = last_charged + 1 month`; Postgres clamps month-end (Jan 31 → Feb 28).
- Edge Function `verify_jwt = false`; auth is the `x-ingest-secret` header, compared in constant time.

**Known limits.**
- shortcut: T1/T2 date comes from `received_at`; an email delayed past midnight lands on the next day. Upgrade if it shows up.
- Subscription cycle is always `monthly` from T4; yearly mandates need a manual edit.

**Project.** Supabase `finance-tracker`, ref `nvwxqmykyotmwfsdvvim`, region ap-south-1 (Mumbai), free plan.
Free plan allows 2 active projects; this + `study-tracker` uses both.

**Open flags.**
- Free-tier pausing after ~7 days idle: unsure whether Edge Function calls count. Mitigated by the daily heartbeat (M2).

## 2026-12-01 — M2

**Deploy.** Migration `init` applied; `ingest` v1 deployed with `verify_jwt=false`; owner row inserted; signups disabled (by you).
`SUPABASE_SERVICE_ROLE_KEY` confirmed injected (resolves M1 flag).

**Secret via CLI, not dashboard prompt.** The MCP secret prompt was unavailable. `INGEST_SECRET` lives in gitignored
`supabase/functions/.env` and was pushed with `supabase secrets set --env-file`. It never appears in chat or git.

**Apps Script labels per message, not per thread.** HDFC alerts share subjects ("View: Account update…"), so Gmail threads
them together; a thread label would hide future alerts in that thread. Uses the Gmail advanced service
(`Users.Messages.list/modify`). Re-lists after each batch instead of paginating, since labelling shifts results.

**Heartbeat.** `POST {"ping": true}` → counts `raw_emails` (a real query). Apps Script `heartbeat` runs daily; a failure
makes Apps Script email you, which doubles as a "project paused" alarm.

**Accepted advisor warning.** `is_owner()` is SECURITY DEFINER and callable by `authenticated` via RPC. It only reveals
whether the caller is the owner, and signups are off. Not worth a private schema. "Leaked password protection" is
irrelevant (magic link only).

**Bug: live T3 bodies wrap fields in `*bold*`.** `getPlainBody()` renders `<b>` as `*…*`
(`*Rs. 2399.00*`, `*ANTHROPIC* CLAUDE SUB*`); the fixture had none, so all 5 card spends went to `unparsed`.
Fix: T3 regex allows an optional `*` around each field; asterisks inside merchant names (`RAZ*SWIGGY`) are kept.
Regression fixture: `t3_cc_spend_live.txt` (tracking links redacted). Fixed by reparse; no re-send needed.

**Deploys go through the CLI** (`supabase functions deploy ingest --no-verify-jwt`). The MCP redeploy reused a stale
absolute import-map path and failed; the CLI uploads repo files directly.

**Backfill result (2026-12-01).** 158 emails: 146 parsed (105 UPI debit, 35 UPI credit, 5 card, 1 e-mandate),
5 ignored (Oct 31 IST), 7 unparsed. 145 transactions, 0 duplicates. Anthropic T3+T4 → 1 transaction + 1 subscription.

**Unparsed templates seen (left in queue, parsers on request):** balance notice ×4, declined card txn ×1,
e-mandate registration (Spotify) ×1, upcoming e-mandate reminder (Anthropic) ×1.

**Live payloads as fixtures.** `raw_emails.body` stores exactly what Apps Script sent, so `*_live.txt` fixtures come from SQL,
no extra logging code.

## 2026-12-01 — M3

**Sign-in = email + password (revised 2026-12-01).** Magic links break in iOS home-screen PWAs (Safari has separate storage); the 6-digit email code needed a custom Magic Link template, which on the free plan requires custom SMTP. Chosen: password, set once via SQL; `signInWithPassword`; session auto-refreshes so it is entered once per install.

**Data layer = plain supabase-js + small hooks (no TanStack Query).** Inbox confirms are optimistic and roll back on error.
**Navigation = 3-tab state, no router.** Standalone PWA has no URL bar/back; `#add` / `#list` hash only picks the first tab.
**"Always for this payee"** upserts `payee_rules(match_text = payee)` and confirms every other pending txn from that payee.
**Split (M3)** = edit `my_share_paise` (Half / Third shortcuts). Owed people come in M5.
**Search spans all months**; without search the list is one IST month. Spent = my share of non-transfer debits.
**Category colours live in the client** (`web/src/lib/tickets.ts`, keyed by seeded name), not a DB column. Renamed or new
categories fall back to a neutral ticket; add a `color` column if categories become editable (M4 Settings).

**Visual world: Conductor's Ticket Roll** (chosen on the Impeccable decision page). Satchel-dark ground, paper stub for
the focused payment, one fare-ticket colour per category, Sofia Sans + Sofia Sans Condensed (self-hosted via
@fontsource). Contract: `.impeccable/surfaces/web-src-app-tsx.md`. Product record: `PRODUCT.md`.

**Demo mode (dev only).** `npx vite --config vite.demo.config.ts` aliases the Supabase client to `web/demo/fake-supabase.ts`
with synthetic data, for screenshots without signing in. Never part of the production build.

**Hosting.** Vercel project `web`, production URL https://web-sigma-ten-92.vercel.app. `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` set as production env vars (publishable key is browser-safe; RLS protects data).

## 2026-12-01 — Scope change, step 1 (agreed via grilling session)

- **Tracking starts 1 Dec 2026 (IST)** (`TRACK_FROM`, web/src/lib/inbox.ts). Earlier months stay visible in Transactions but are read-only: no edit, sort, split or nagging.
- **Inbox = today's ledger** (IST midnight to midnight): "Spent today" (red) and "Received today" (green, only if > 0), today's rows newest first. Unsorted rows from earlier tracked days stay pinned as "Left from <day>" until sorted, since every transaction needs a category.
- **Sorting moved into a full-screen sheet** ("Sort N payments"): one paper stub at a time, punch, next rises; up-next list; Note, Split flag, Always for this payee.
- **Money-in categories**: `categories.kind` = spend | income; income = Allowance, Repayment, Refund, Other income. Credits only see income tickets.
- **Split is a flag** (`transactions.is_split`), set at end of day, on cash entry, or in the edit sheet. Who owes what and the automatic my-share come in step 2.
- **Red/green**: −₹x in `--color-out` #ff6f61, +₹y in `--color-in` #5fd38d; on paper, #b3261e / #1e6b35. Transfers stay grey.
- **Card payments** carry a "Card" tag; checking one = categorizing it. "Delete payment" (was "Remove duplicate", renamed in Bug fixes) deletes the row (its bank email is kept).
- **Tabs**: Inbox · Transactions now; Budget and Who owes me are added in steps 2 and 3 (final order: Inbox · Budget · Who owes me · Transactions). Add cash opens from the Inbox "+ Cash" button.

## 2026-12-01 — Step 2: Who owes me

- **my_share is owned by the database**: triggers keep `my_share_paise = amount_paise − sum(owed.amount_paise)` on any owed insert/update/delete and on amount edits. The app never writes my_share; Budget (step 3) reads it.
- **`set_split(txn, people jsonb)`** replaces a transaction's open debts atomically; settled debts stay; over-assigning fails the `my_share between 0 and amount` check, so nothing changes. Empty list = "not split after all" (clears the flag unless something was already paid back). Owner-only via RLS; anon has no execute.
- **Settling**: `owed.settled_at` (new) + `settled_txn_id` (the repaying UPI credit, or null for cash).
- **Repayment suggestions** appear in the sort sheet for money in: a person's whole open total or a single debt with the exact amount; names found in the sender name rank first. Accepting settles those debts and files the credit as Repayment.
- **Equal split** rounds each other person down to the paisa; the remainder stays with you.
- Names are free text with suggestions from past names; grouping is case-insensitive.
- Tabs now: Inbox · Who owes me · Transactions (Budget joins in step 3 between Inbox and Who owes me).

## 2026-12-01 — Step 3: Budget

- **`month_budgets(month, total_paise)`** holds the monthly total (takes priority); category limits stay in `budgets`. Owner-only RLS, anon revoked.
- **Carry-forward at read time**: the plan for a month = the latest `month_budgets` row on or before it, plus that same month's category limits. No copy job; editing a month writes that month's rows. Clearing all category limits for a month sticks (limits come from the plan's own month).
- **Spent** = my share of debits that aren't transfers, from 1 Dec (tracked) only. Card spends count on the day made; money in never reduces spending.
- **Projection** (web/src/lib/budget.ts, unit-tested): average per elapsed IST day × days left, plus active subscriptions whose `next_due` is later this month, walked day by day to find the run-out date.
- **Early estimate**: days 1–4 show the projection muted with no over-budget alarm (on Budget or the Inbox line), since one big day swings it. (A "Last month" stat was planned here; removed in Step 2: pages.)
- **Warnings (in-app)**: Budget shows red bar/amounts at ≥80% and over; Inbox shows one line when the month is projected over budget (after day 4) or a category passes 80% of its limit. The 10 pm push carries the same warning (see Push).
- **Tabs final**: Inbox · Budget · Who owes me · Transactions.

## 2026-12-01 — Push: the 10 pm reminder

- **One push a night, budget warning inside it** (user picked this over instant alerts). Title "N payments to sort" with the budget warning as the body; "Budget" when nothing is left to sort but a warning stands; **nothing on a quiet night**.
- **Trigger**: Apps Script `run` (already every 10 min) posts `{remind:true}` on its first run after 22:00 IST; Script Property `REMINDED_ON` makes it once a day, retrying until midnight on failure. No pg_cron/pg_net, no secret in the database.
- **Sender**: the `ingest` Edge Function (same secret check) builds the message (`remind.ts`, unit-tested; pace maths mirrors web/src/lib/budget.ts) and sends Web Push with `jsr:@negrel/webpush` (WebCrypto, no Node shims). Dead subscriptions (404/410) are deleted.
- **Keys**: VAPID pair generated locally; private half is the `VAPID_KEYS` secret (base64 JWK JSON, gitignored `.env`); public half is in web/src/lib/push.ts. JWT `sub` is the app URL, not an email.
- **Device**: `push_subscriptions(endpoint, p256dh, auth)`, owner-only RLS. The Inbox shows a "Turn on" prompt until enabled (iOS asks for permission only from a tap, and only in the home-screen app); the app re-saves the subscription on each open in case it rotated. Turning off = iPhone Settings → Notifications.
- **Service worker**: `public/push-sw.js` imported into the Workbox SW; tapping the notification focuses or opens the app.

## 2026-12-01 — Bug fixes

- **Safe per day = what's left ÷ days after today**, rounded to the paisa (`Math.round`, was `Math.floor`). Today's spend is already in Spent, so today no longer counts as a day left; on the last day it shows everything left; overspent shows ₹0. Label stays "Safe per day": "Safe per day from tomorrow" wraps to two lines in the 3-column grid at 390px. `remind.ts` has no safe-per-day maths, so the push is unchanged.
- **"Delete payment"** replaces "Remove duplicate" in the edit sheet (armed state "Tap again to delete"); it shows on every payment, not just duplicates. Two-tap confirm and placement below Save unchanged.
- **Debts without a transaction.** `owed.transaction_id` is nullable and `owed.note` holds what it was for (migration `owed_manual`). Added from the "Add" button on Who owes me (`DebtSheet`: Name with past names, Amount, Note); tapping one opens the same sheet to edit or delete it. Listed as its note, or "Added by hand". `tg_owed_my_share` was left as is: with no transaction on old or new, `id in (null, null)` updates nothing (tested). They never touch my_share, Spent or the Budget. RLS stays owner-only; anon still has no access (tested).
- **Who owes me is manual (decided 2026-12-02, replaces the planned `settle_person` + Sort-sheet suggestions).** Money in is sorted like any payment: the Sort sheet no longer suggests repayments, and nothing links a credit to a debt (`matchRepayment`, `loadOpenOwed` removed). You clear debts yourself on Who owes me: "Paid back" per debt opens `PaybackSheet` (amount prefilled with the full debt), "All ₹X paid back" per person settles every open debt. New debts settle with `settled_txn_id = null`; the Paid back list shows only the day (no more Cash/UPI guess). Splits stay as before: a flag on the payment, names added on Who owes me.
- **`settle_debt(p_id, p_amount)`** (migration `settle_debt`), owner-only like `set_split`: settles one open debt; a part payment shrinks the open row and inserts a settled row for the paid part on the same transaction (note copied), so my_share never changes (tested). Shrink first, then insert, so the my_share check never sees more owed than the amount. Fails for ≤ 0, more than the debt, or an already-settled debt.
- **Splitting stays two-step (decided 2026-12-02, replaces "open AssignSheet straight away").** Split remains a flag set while sorting/adding/editing; you name who owes on Who owes me from that payment ("Split, add who owes"), as before.
- **Lent** = a new spend category 💸 (migration `lent_category`, sort 13, right after Other; ticket colour #b7e3ee in `tickets.ts`). Picking the Lent ticket (Sort sheet, Add cash) or choosing it in the edit sheet also flags the payment split, so it shows under "Split, add who owes"; there it opens AssignSheet with one name row fixed at the full amount ("Save who you lent to"). The Lent ticket is the toggle: a separate Lent chip next to Split would be a second control for the same choice, since tapping a ticket is what saves. Once named, my_share = 0, so Lent never counts toward Spent (tested); until named it counts like any unnamed split. Budget hides the Lent line when it's ₹0.
- **Row tag** (`splitTag`, lib/owed.ts): "Split" until anyone is named, then "Split · yours ₹X", or "Lent" when my share is ₹0 (not repeated when the category is already Lent).

## 2026-12-02 — Step 2: pages

- **Left to spend today** (Inbox, every day): `dayAllowance` in lib/budget.ts = round((total − spent before today) ÷ days left including today), never below ₹0; left = allowance − spent today. Same Spent rule as `budgetView` (my share of tracked non-transfer debits). Shown on a small perforated paper stub under Spent/Received, like the Budget projection: "₹X left today · of ₹Y", "₹X over today" in out-ink, or "Budget used up" with how far over the month is. No budget for the month → a "Set a monthly budget" link that opens the Budget tab.
- **Yesterday recap** replaces the empty-today paragraph (kept below it, smaller): my share spent, payments, top category, and over/under yesterday's own allowance (`dayRecap`). Hidden before 1 Dec; "Nothing spent yesterday" when there were none.
- **One budget load for the Inbox**: it calls `loadBudget(currentMonth())` once and hands it to both the card and `BudgetLine` (which no longer loads its own copy). On the 1st, yesterday is last month, so it also calls `loadBudget(last month)` when that month was tracked: yesterday's allowance needs that month's total and its earlier days, which only that call has.
- **Demo**: `?quiet` hides today's demo rows to show the empty-day Inbox; three rows were added for yesterday.
- **Budget stats are two boxes**: Per day so far and Safe per day. "Last month" and its data path (`prevTxns`, `prevAvg`) are gone.
- **Subscriptions live on the Budget page** (below Categories): monthly total (yearly ÷ 12, rounded to the paisa; paused left out) and an Add button; each row shows name, ₹/month or ₹/year, "next 18 Dec" (year added when it isn't this year), and the account; paused ones sink to the bottom, dimmed. `SubscriptionSheet` adds/edits/pauses/deletes (two-tap "Delete subscription"). Deleting one that a payment links to just unlinks it (`on delete set null`).
- **Stale due dates roll forward at read time** (`nextDue` in lib/budget.ts): a `next_due` before today moves on by its cycle until it's today or later, counted from the original day so month ends don't drift (31 Oct → 30 Nov → 31 Dec → 28 Feb). Used for the rows and for the `budgetView` projection; never written back by itself. The edit sheet opens with the rolled date, so saving it stores that date.
- **Projection**: unchanged rule (active subscriptions due after today, this month), fed with rolled dates; a yearly one counts only in its due month. `loadBudget` now loads every subscription (paused too) with all columns, sorted by name.

- **Lending date** (`lentOn` in lib/owed.ts): the payment's IST day when the debt has one, else `owed.lent_on` (new, nullable; migration `owed_lent_on`), else the IST day it was added. DebtSheet has a "Date lent" field (defaults to today). Who owes me shows the date on each open debt, "since <oldest>" on each person, "lent … · paid …" in Paid back, and sorts each person's debts oldest first.
- **`settle_debt` copies `lent_on`** to the paid-back part of a part payback (same migration redefines it), so the split-off row keeps its lending date (tested).
- **The 10 pm push rolls stale due dates too** (decided 2026-12-02): `remind.ts` has its own copy of `nextDue` (the Edge Function can't import web code) and the push query now fetches `cycle`, so its pace warning counts the same subscriptions as the Budget page. Keep the two copies in step, as with the rest of the pace maths.

## 2026-12-02 — Transactions shows Net

- **Net replaces Spent on Transactions** (month header and each day header): money in minus my share of money out (`net` in lib/inbox.ts, tested). Transfers stay out, as with Spent. "+₹x" in green, "−₹x" in red, plain at zero. Budget and the Inbox still show Spent.

## 2026-12-07 — Spent = sent − credits that offset spending

- **Spent = sent − credits that offset spending; only the Income category is excluded; Who owes me no longer affects totals.** For any period: sum of debits minus sum of credits whose category has `offsets_spent = true`. Transfers are left out on both sides; all accounts count; `my_share_paise` is in no total. One rule (`spentDelta` in web/src/lib/inbox.ts, mirrored in `remind.ts`) feeds Transactions (header and day totals, renamed from Net), Budget (headline, pace, projection, run-out, safe per day), the Inbox ("Spent today", left today, yesterday recap) and the 10 pm push. Code reads only the flag, never category names. Checked against real data: 1–6 Dec debits ₹4,560.44, 10 Repayment credits ₹2,147.00 → Spent ₹2,413.44.
  Cost: a split bill counts in full until the payback lands, and an untagged credit lowers Spent until you tag it.
- **Categories** (migration `spent_rule`): `categories.offsets_spent` added; "Other income" (16) renamed Income with `offsets_spent = false`; Allowance (13) deleted. The migration refuses to run if either had transactions, or if Allowance still had payee rules or budgets. Income is the only non-offsetting category (checked by the migration).
- **Who owes me is a tracker only.** Triggers `owed_my_share` and `amount_my_share` dropped; `my_share_paise` and `owed` stay for history. `set_split` now checks over-assigning itself (that used to fail the my_share check, which is dropped too so an amount can be lowered). "Split · yours ₹x" and AssignSheet's "Your share" are gone; the row tag is just "Split". Lent counts as sent; its payback (Repayment) counts as received.
- **Budget categories** show each spend category's debits, plus one "Received back" line (credits that offset spending, shown negative) so the lines add up to the headline. "Income this month: ₹x" sits below, outside the total. Limits compare against debits only.
- **Bank and cash balances** (Inbox, under Spent today). `account_balances(account_id, as_of timestamptz, balance_paise, source email|manual)`, owner-only RLS. Live balance = latest anchor + that account's credits − debits after `as_of` (Income and transfers included; the money rule applies only to Spent).
  - **Anchor time = when the balance email arrived, not the "as on" date.** On the real Nov–Dec emails every transaction before arrival was already inside the figure, including after-midnight ones (21 Nov 01:02 ₹388 credit, 28 Nov 01:21 ₹20 debit); a date-only cutoff was off in 2 of 4 weeks. Tested with the real 27 Nov → 4 Dec numbers (web/src/lib/inbox.test.ts).
  - HDFC "Available balance … as on 04-DEC-26" emails parse as `BALANCE` (`parsers/balance.ts`); `ingest_email` stores the anchor on the savings account. Manual "Set bank balance" / "Set cash in hand" anchors are true as of the tap. No anchor → a tappable "Set".
- **Transfers can now be marked** (was impossible: nothing set `is_transfer`). Sort sheet "Transfer" toggle and an edit-sheet checkbox. A savings debit can be filed as "Cash withdrawal", which also adds a cash credit marked transfer (the cash side). shortcut: un-marking a transfer later doesn't remove that cash row; delete it by hand.

## 2026-12-25 — Speed and reliability pass

- **The phone keeps a copy of the last data** (your call). `useCached` (web/src/lib/cache.ts) shows it at once and always refreshes; still no TanStack Query, since keeping last-known data and dropping late replies is all that was needed. Cost: payments and balances sit unencrypted in the app's `localStorage` until sign-out. Bank email text is never saved.
- **Offline isn't signed out.** auth-js returns "no session" when it can't refresh the token, so Login shows only when there's no error with it, or on `SIGNED_OUT`.
- **Refresh on return** (`visibilitychange`), without remounting, so open sheets keep what you typed. "Today" and the current month move on too.
- **Sorting doesn't wait for the network.** The next payment rises after the punch; a failed save puts the payment back with its note and Split, and shows a toast if the sheet is closed. This makes the M3 "confirms are optimistic" line true.
- **Payee rules have a direction** (migration `payee_rules_direction`): some payees both pay and get paid, and "Always" on one side was filing the other. It also no longer touches payments from before 1 Dec.
- **"Last time" is a hint, not a rule**: the category last used for the same payee and direction is marked, and a tap still files it.
- **Cash withdrawals carry `upi_ref = cash:<payment id>`** on the cash row, so the unique index stops a double tap or a retry adding it twice. Cash rows made before this don't have it.
- **`saveBudget` deletes last**: limits are written, then the total, then removed limits are deleted. A failure part way loses no limits, and saving again finishes the job. Cost: until then, a removed limit can still show.
- **Paid-back debts can be reopened**, and **bank emails that couldn't be read** are listed at the bottom of Transactions.
- **Fonts are precached** (latin, plus latin-ext because ₹ is there) and `/assets/*` is cached for a year (web/vercel.json).
- **No code splitting**: the service worker drops old files on update, so an app left open could ask for a chunk that no longer exists.

## 2026-12-25 — Issues #20 to #23

- **Marking a transfer is one database transaction** (migration `mark_transfer`): the payment and the cash side of a withdrawal are written together or not at all, using the stored amount and time. "Card bill or other account" removes a cash row left for that payment. Owner-only; `anon` can't run it. Deploy the migration before the app. Filing a payment under a category, un-marking a transfer or deleting the payment first removes its `cash:` row (`dropCash`), because the marking may have succeeded with its reply lost. Cash rows from before 25 Dec have no link and still need deleting by hand; changing the amount of a marked withdrawal doesn't change its cash row.
- **A finished save closes only its own sheet** and refreshes whatever is on screen, so a slow one can't close a sheet opened after it. Cancel is off while a save runs: leaving never stopped the save, it only hid a failure and let the old values be saved over the new.
- **Deletes ignore taps for half a second after "Tap again to delete"** (`DeleteButton`), so a double tap can't confirm.
- **One error, one Retry** per screen. If saved data is still showing after 3 s without a reply, a small line says so.
- **Failed sorts are counted in one toast.** With a sheet open, the toast sits at the top, clear of the buttons.
