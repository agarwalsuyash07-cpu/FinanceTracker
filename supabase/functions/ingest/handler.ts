import { parseEmail, type Parsed } from "./parse.ts";

export type Email = { gmail_id: string; received_at: string; subject: string; body_plain: string };

export type Deps = {
  secret: string;
  ingest: (e: Email, parsed: Parsed | null, error: string | null) => Promise<unknown>;
  listReparse: () => Promise<Email[]>;
  ping: () => Promise<number>;
  remind: () => Promise<unknown>;
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// deno-lint-ignore no-explicit-any
function isEmail(v: any): v is Email {
  return typeof v?.gmail_id === "string" && v.gmail_id.length > 0 && v.gmail_id.length <= 128 &&
    typeof v.received_at === "string" && !Number.isNaN(Date.parse(v.received_at)) &&
    typeof v.subject === "string" && typeof v.body_plain === "string" && v.body_plain.length <= 200_000;
}

// Parser crash is stored as parse_status='error' (never dropped); DB failure throws → 500 → Apps Script retries.
function processEmail(e: Email, deps: Deps) {
  let parsed: Parsed | null = null, error: string | null = null;
  try {
    parsed = parseEmail(e.body_plain, e.received_at);
  } catch (err) {
    error = String(err);
  }
  return deps.ingest(e, parsed, error);
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!deps.secret || !safeEqual(req.headers.get("x-ingest-secret") ?? "", deps.secret)) {
    return json({ error: "unauthorized" }, 401);
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  try {
    // Daily heartbeat from Apps Script: a real DB query so the free-tier project isn't paused as idle.
    if (body?.ping === true) return json({ ok: true, raw_emails: await deps.ping() });
    if (body?.remind === true) return json(await deps.remind()); // Apps Script, first run after 22:00 IST

    if (body?.reparse === true) {
      const emails = await deps.listReparse();
      const results = [];
      for (const e of emails) results.push(await processEmail(e, deps));
      return json({ count: emails.length, results });
    }
    if (!isEmail(body)) return json({ error: "invalid payload" }, 400);
    return json(await processEmail(body, deps));
  } catch (err) {
    console.error(err);
    return json({ error: "ingest failed" }, 500);
  }
}
