---
version: 1
slug: "web-src-app-tsx"
primary_target: "web/src/App.tsx"
related_targets: []
---

Scope: web/ app shell — Inbox, Add cash, Transactions. Mode: Operate. Mobile-first iPhone 13 PWA, dark only, one-handed.
Job: review auto-imported HDFC payments in one tap; add cash in ≤3 taps; browse and edit history.

## Direction contract
THESIS: Categories are a bus conductor's colour-coded fare tickets; confirming a payment punches its ticket. Refuses the dark-fintech card dashboard with a neon accent.
OWN-WORLD: Satchel-dark warm ground #1A1512, tin-rack surface #26201B, ticket-paper ink #F3EADF; twelve paper-ticket colours, one per category, used only for categories. Sofia Sans for UI, Sofia Sans Condensed heavy numerals for amounts, tabular figures. Standard controls; no gradients, glass, or glow.
STORY: Suyash opens the app, sees the newest unsorted payment as a paper stub, taps its fare ticket, the stub is punched and the next one rises. Done in seconds.
FIRST VIEWPORT: Inbox. Top: title and count left. Middle: one paper stub (perforated top edge) with amount in large condensed numerals, payee, account, time; note/split/always controls under it. Bottom thumb zone: 3×4 grid of ticket-coloured category chips. Tab bar below: Inbox, Add, Transactions.
FORM: Conductor's ticket roll, #1 on my ordered list (pick card). seed:5779d6e3def980b7
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
Signature interaction: the punch — chip tap scales in a satchel-coloured disc that reads as a hole through the stub (200ms ease-out), the stub tints to the ticket colour, then the next stub rises (240ms); reduced motion = instant swap via the global duration rule.
