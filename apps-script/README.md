# Apps Script: Gmail → Supabase

Sends every HDFC alert email to the `ingest` Edge Function, then labels it `fin/done`.
Runs as you inside your Google account: no OAuth app, no refresh tokens to expire.

## Setup (once, ~5 min)

1. Open https://script.google.com → **New project**. Rename it `HDFC ingest`.
2. **Project Settings** (gear) → tick **Show "appsscript.json" manifest file in editor**.
3. **Editor**: replace `Code.gs` with [`Code.gs`](Code.gs) and `appsscript.json` with [`appsscript.json`](appsscript.json). Save.
   (The manifest turns on the **Gmail API** advanced service; you'll see it under *Services*.)
4. **Project Settings → Script Properties → Add**:
   | Property | Value |
   |---|---|
   | `INGEST_URL` | `https://nvwxqmykyotmwfsdvvim.supabase.co/functions/v1/ingest` |
   | `INGEST_SECRET` | the value after `INGEST_SECRET=` in `supabase/functions/.env` (local only, never committed) |
5. Editor → pick **`setup`** → **Run** → authorize.
   Google shows "Google hasn't verified this app" because it's your own script: **Advanced → Go to HDFC ingest (unsafe) → Allow**.
6. Pick **`run`** → **Run**. This starts the November backfill. **Executions** shows `sent=N failed=0`.
   A run stops after ~4.5 min; the 10-min trigger continues automatically, or press Run again.

## What it does

- `run` (every 10 min): syncs alerts, then on its first run after 22:00 IST asks the server for the 10 pm push (once a day, via Script Property `REMINDED_ON`).
  Sync searches `from:alerts@hdfcbank.bank.in -label:fin/done after:2026/10/31`, POSTs each message, labels it on HTTP 200.
  - 5xx: stops and retries next run. 4xx: skips that email this run and leaves it unlabelled. 401: fails loudly (secret mismatch).
- `heartbeat` (daily ~9:00 IST): `{"ping": true}` runs a real DB query so the free-tier project doesn't pause as idle.
  If it fails, Apps Script emails you: that's your early warning that Supabase is paused or down.

## Maintenance

- **Re-send an email**: remove its `fin/done` label. Ingest is idempotent per Gmail id.
- **Re-parse after a parser fix**: `POST {"reparse": true}` to `INGEST_URL` with the `x-ingest-secret` header.
- **Rotate the secret**: edit `supabase/functions/.env`, run
  `npx supabase secrets set --env-file supabase/functions/.env --remote=nvwxqmykyotmwfsdvvim --yes`,
  then update `INGEST_SECRET` in Script Properties.
- **Quotas** (free Gmail account): 20k URL fetches/day, 90 min trigger runtime/day. An idle run takes ~1–2 s.
