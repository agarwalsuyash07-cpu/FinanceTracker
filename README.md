# Finance Tracker

A personal money tracker for one person. HDFC alert emails become transactions automatically; a phone PWA is used to sort them, add cash, keep a budget and track who owes what.

```
Gmail (HDFC alerts)
   │  Apps Script, every 10 min (apps-script/)
   ▼
Supabase Edge Function `ingest` (supabase/functions/ingest/)
   │  parse email → ingest_email() SQL function (one transaction: dedupe, payee rules, insert)
   ▼
Postgres + RLS, owner only (supabase/migrations/)
   ▲                                   │  10 pm: Apps Script → ingest {remind:true} → Web Push
   │  supabase-js, publishable key     ▼
PWA on Vercel (web/)  ◄──── push notification
```

| Part | Docs | Run / test | Deploy |
|---|---|---|---|
| `web/` PWA | [`web/README.md`](web/README.md) | `npm run dev`, `npx vitest run` | `cd web && npx vercel --prod` |
| `supabase/functions/ingest` | [`docs/decisions.md`](docs/decisions.md) M1/M2, Push | `cd supabase/functions/ingest && deno task test` (PGlite, no Docker) | `supabase functions deploy ingest --no-verify-jwt` |
| `supabase/migrations` | [`docs/decisions.md`](docs/decisions.md) | covered by the `*_db.test.ts` tests above | apply to project `nvwxqmykyotmwfsdvvim` |
| `apps-script/` | [`apps-script/README.md`](apps-script/README.md) | run `run` in the Apps Script editor | paste into script.google.com |

- **Why**: [`docs/decisions.md`](docs/decisions.md). Every design decision with its reason and cost, newest at the bottom. Add to it whenever a decision changes.
- **Product & design**: [`PRODUCT.md`](PRODUCT.md), [`DESIGN.md`](DESIGN.md). The visual contract is in `.impeccable/surfaces/`.
- **Secrets**: `supabase/functions/.env` (`INGEST_SECRET`, `VAPID_KEYS`) and `web/.env.local` are gitignored. Templates: `*.env.example`.
