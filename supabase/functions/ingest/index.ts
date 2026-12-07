import { ApplicationServer, importVapidKeys, PushMessageError } from "@negrel/webpush";
import { createClient } from "@supabase/supabase-js";
import { type Email, handle } from "./handler.ts";
import { type Plan, reminder } from "./remind.ts";

// Service role bypasses RLS; key stays server-side (auto-injected by Supabase).
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const TRACK_FROM = "2026-11-30T18:30:00Z"; // 1 Dec 2026, 00:00 IST
const IST_MS = 330 * 60_000;
// deno-lint-ignore no-explicit-any
const must = ({ data, error }: { data: any; error: unknown }) => {
  if (error) throw error;
  return data;
};

// Builds tonight's message and pushes it to every saved device; dead subscriptions are dropped.
async function remind() {
  const devices: { endpoint: string; p256dh: string; auth: string }[] = must(await db.from("push_subscriptions").select("endpoint,p256dh,auth"));
  if (!devices.length) return { sent: 0 };

  const now = new Date();
  const month = new Date(now.getTime() + IST_MS).toISOString().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const pending = await db.from("transactions").select("*", { count: "exact", head: true }).eq("status", "pending").gte("occurred_at", TRACK_FROM);
  if (pending.error) throw pending.error;

  const row = must(await db.from("month_budgets").select("month,total_paise").lte("month", `${month}-01`).order("month", { ascending: false }).limit(1))[0];
  let plan: Plan | null = null;
  if (row) {
    const [limits, txns, subs, cats] = await Promise.all([
      db.from("budgets").select("category_id,limit_paise").eq("month", row.month),
      db.from("transactions").select("direction,is_transfer,amount_paise,category_id,occurred_at")
        .gte("occurred_at", new Date(Date.UTC(y, m - 1, 1) - IST_MS).toISOString())
        .lt("occurred_at", new Date(Date.UTC(y, m, 1) - IST_MS).toISOString()),
      db.from("subscriptions").select("amount_paise,next_due,cycle").eq("active", true).not("next_due", "is", null),
      db.from("categories").select("id,name,offsets_spent"),
    ]);
    plan = {
      total: row.total_paise,
      limits: new Map(must(limits).map((l: { category_id: number; limit_paise: number }) => [l.category_id, l.limit_paise])),
      txns: must(txns),
      subs: must(subs),
      names: new Map(must(cats).map((c: { id: number; name: string }) => [c.id, c.name])),
      income: new Set(must(cats).filter((c: { offsets_spent: boolean }) => !c.offsets_spent).map((c: { id: number }) => c.id)),
    };
  }

  const msg = reminder({ pending: pending.count ?? 0, now, plan });
  if (!msg) return { sent: 0, msg: null };
  const server = await ApplicationServer.new({
    contactInformation: "https://web-sigma-ten-92.vercel.app",
    vapidKeys: await importVapidKeys(JSON.parse(atob(Deno.env.get("VAPID_KEYS")!))),
  });
  let sent = 0;
  for (const d of devices) {
    try {
      await server.subscribe({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }).pushTextMessage(JSON.stringify(msg), { ttl: 7200 });
      sent++;
    } catch (e) {
      if (e instanceof PushMessageError && e.isGone()) must(await db.from("push_subscriptions").delete().eq("endpoint", d.endpoint));
      else console.error(e);
    }
  }
  return { sent, msg };
}

Deno.serve((req) =>
  handle(req, {
    secret: Deno.env.get("INGEST_SECRET") ?? "",
    ingest: async (e, parsed, error) => {
      const { data, error: err } = await db.rpc("ingest_email", {
        p_gmail_id: e.gmail_id,
        p_received_at: e.received_at,
        p_subject: e.subject,
        p_body: e.body_plain,
        p_parsed: parsed,
        p_error: error,
      });
      if (err) throw err;
      return data;
    },
    listReparse: async () => {
      // shortcut: caps one reparse call at 200 emails, call again if more remain.
      const { data, error } = await db.from("raw_emails")
        .select("gmail_id, received_at, subject, body_plain:body")
        .in("parse_status", ["unparsed", "error"])
        .limit(200);
      if (error) throw error;
      return data as Email[];
    },
    ping: async () => {
      const { count, error } = await db.from("raw_emails").select("*", { count: "exact", head: true });
      if (error) throw error;
      return count ?? 0;
    },
    remind,
  })
);
