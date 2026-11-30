import { createClient } from "@supabase/supabase-js";
import { type Email, handle } from "./handler.ts";

// Service role bypasses RLS; key stays server-side (auto-injected by Supabase).
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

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
  })
);
