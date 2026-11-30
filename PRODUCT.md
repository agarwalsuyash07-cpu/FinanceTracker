# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Vite + React + TypeScript + Tailwind + vite-plugin-pwa, hosted on Vercel. Backend: Supabase (Auth, Postgres with RLS, Edge Functions). Installed as a home-screen PWA on iPhone 13.

## Users
One user: Suyash, a student in India, on his iPhone. Opens the app in two equally common moments: seconds after paying (one new item in the Inbox, categorize, pocket the phone) and an evening batch review (clear 5–15 pending items, glance at totals).

## Product Purpose
Know where and how much he spends, with almost no manual entry. HDFC alert emails become transactions automatically; the app is for quick review, cash entry, and seeing the picture. Basics done well beat many features done badly.

## Positioning
Built on his own bank's alert emails (UPI debit/credit, credit card, e-mandate), so nearly every transaction arrives without typing. Manual entry exists only for cash.

## Operating Context
- Transactions arrive as `pending`; payee rules auto-confirm known payees.
- Cash is entered by hand: amount first, then category, optional note. Three taps max.
- One-handed use on a 6.1" phone; primary controls belong in the bottom half.
- Credit card bill payments are transfers and never count as spending.

## Capabilities and Constraints
- Money is integer paise; displayed as Indian rupees with Indian digit grouping (₹1,00,000.00).
- All times shown in Asia/Kolkata.
- English UI. Dark mode only.
- Sign-in: email + password (magic links break in iOS home-screen PWAs; email codes need custom SMTP).
- Screens in scope now: Inbox, Add cash, Transactions. Later: Overview, Budgets, Subscriptions, Owed, Settings.

## Evidence on Hand
Real November 2026 data in Supabase: ~145 transactions (UPI, card, one subscription), 12 seeded categories with emoji. No invented data in the UI.

## Product Principles
1. Zero friction for the common case: confirming a categorized transaction is one tap.
2. Amounts are the hero; everything else supports reading them.
3. Never lose data: anything the parser can't read stays visible somewhere.
4. One-handed first: reach decides placement.
5. No AI slop: deliberate, specific choices over templated defaults.

## Accessibility & Inclusion
WCAG AA contrast, 44pt+ tap targets, respects reduced motion. No extra needs.
