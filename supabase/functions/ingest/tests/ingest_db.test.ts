// End-to-end: HTTP handler → parsers → ingest_email() on in-process Postgres (PGlite), no Docker.
import { assertEquals, assertRejects } from "@std/assert";
import { PGlite } from "@electric-sql/pglite";
import { type Email, handle } from "../handler.ts";
import { loadFixture } from "./fixtures.ts";

const SECRET = "test-secret";
const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";

// Minimal stand-ins for what Supabase provides: roles, auth.users, auth.uid().
const PRELUDE = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
`;

async function setup() {
  const db = new PGlite();
  await db.exec(PRELUDE);
  const dir = new URL("../../../migrations/", import.meta.url);
  const files = [...Deno.readDirSync(dir)].map((e) => e.name).filter((n) => n.endsWith(".sql")).sort();
  for (const f of files) await db.exec(Deno.readTextFileSync(new URL(f, dir)));
  const deps = {
    secret: SECRET,
    ingest: async (e: Email, parsed: unknown, error: string | null) =>
      (await db.query<{ r: unknown }>("select public.ingest_email($1, $2, $3, $4, $5::jsonb, $6) as r", [
        e.gmail_id, e.received_at, e.subject, e.body_plain, parsed ? JSON.stringify(parsed) : null, error,
      ])).rows[0].r,
    listReparse: async () =>
      (await db.query<Email>(
        "select gmail_id, to_json(received_at) #>> '{}' as received_at, subject, body as body_plain from public.raw_emails where parse_status in ('unparsed','error')",
      )).rows,
    ping: async () => (await db.query<{ n: number }>("select count(*)::int as n from public.raw_emails")).rows[0].n,
  };
  const send = (body: unknown, secret = SECRET) =>
    handle(new Request("http://local/ingest", { method: "POST", headers: { "x-ingest-secret": secret }, body: JSON.stringify(body) }), deps);
  const rows = async <T = Record<string, unknown>>(sql: string) => (await db.query<T>(sql)).rows;
  return { db, send, rows };
}

function email(name: string, over: Partial<Email> = {}): Email {
  const f = loadFixture(name);
  return { gmail_id: f.gmail_id, received_at: f.received_at, subject: f.subject, body_plain: f.body, ...over };
}

const TXNS = `select t.direction, t.amount_paise::int as amt, t.my_share_paise::int as share, t.payee, t.upi_ref,
  t.status, a.type as acct, a.last4, t.subscription_id is not null as is_sub, t.occurred_at
  from public.transactions t join public.accounts a on a.id = t.account_id order by t.occurred_at`;

Deno.test("T1, T2, T3 each create one pending transaction with my_share = amount", async () => {
  const { send, rows } = await setup();
  for (const n of ["t1_upi_debit.txt", "t2_upi_credit.txt", "t3_cc_spend.txt"]) {
    assertEquals((await send(email(n))).status, 200, n);
  }
  const t = await rows<Record<string, unknown>>(TXNS);
  assertEquals(t.map((r) => [r.direction, r.amt, r.share, r.payee, r.acct, r.last4, r.status]), [
    ["debit", 239900, 239900, "ANTHROPIC* CLAUDE SUB", "credit_card", "9565", "pending"],
    ["credit", 8000, 8000, "SENDER NAME", "savings", "9966", "pending"],
    ["debit", 2000, 2000, "RHEMA TRANSPORT", "savings", "9966", "pending"],
  ]);
  assertEquals((t[0].occurred_at as Date).toISOString(), "2026-11-24T15:26:22.000Z");
  const raw = await rows("select parse_status, template from public.raw_emails order by received_at");
  assertEquals(raw.map((r) => [r.parse_status, r.template]), [["parsed", "CC_SPEND"], ["parsed", "UPI_CREDIT"], ["parsed", "UPI_DEBIT"]]);
});

Deno.test("seeded accounts claim the first last4; an unknown card auto-creates an account", async () => {
  const { send, rows } = await setup();
  await send(email("t3_cc_spend.txt"));
  const other = email("t3_cc_spend.txt", { gmail_id: "x-other-card" });
  other.body_plain = other.body_plain.replace("Credit Card ending 9565", "Credit Card ending 1234");
  await send(other);
  const a = await rows("select name, type, last4 from public.accounts order by id");
  assertEquals(a.map((r) => [r.name, r.type, r.last4]), [
    ["HDFC Savings", "savings", null],
    ["HDFC Credit Card", "credit_card", "9565"],
    ["Cash", "cash", null],
    ["HDFC Credit Card ••1234", "credit_card", "1234"],
  ]);
});

Deno.test("replaying the same gmail_id is idempotent", async () => {
  const { send, rows } = await setup();
  await send(email("t1_upi_debit.txt"));
  const res = await send(email("t1_upi_debit.txt"));
  assertEquals(res.status, 200);
  assertEquals((await res.json()).replay, true);
  assertEquals((await rows("select count(*)::int as n from public.transactions"))[0].n, 1);
  assertEquals((await rows("select count(*)::int as n from public.raw_emails"))[0].n, 1);
});

Deno.test("same UPI ref from a different email is a duplicate", async () => {
  const { send, rows } = await setup();
  await send(email("t1_upi_debit.txt"));
  const res = await send(email("t1_upi_debit.txt", { gmail_id: "x-dupe" }));
  assertEquals((await res.json()).status, "duplicate");
  assertEquals((await rows("select count(*)::int as n from public.transactions"))[0].n, 1);
  assertEquals((await rows("select parse_status from public.raw_emails where gmail_id = 'x-dupe'"))[0].parse_status, "parsed");
});

Deno.test("card spend within 2 min, same amount and merchant, is a duplicate; 3 min apart is not", async () => {
  const { send, rows } = await setup();
  await send(email("t3_cc_spend.txt"));
  const near = email("t3_cc_spend.txt", { gmail_id: "x-near" });
  near.body_plain = near.body_plain.replace("20:56:22", "20:57:40");
  assertEquals((await (await send(near)).json()).status, "duplicate");
  const far = email("t3_cc_spend.txt", { gmail_id: "x-far" });
  far.body_plain = far.body_plain.replace("20:56:22", "20:59:30");
  assertEquals((await (await send(far)).json()).status, "parsed");
  assertEquals((await rows("select count(*)::int as n from public.transactions"))[0].n, 2);
});

for (const order of [["t3_cc_spend.txt", "t4_emandate.txt"], ["t4_emandate.txt", "t3_cc_spend.txt"]]) {
  Deno.test(`T3/T4 pair (${order[0].slice(0, 2)} first) → one transaction + one linked subscription`, async () => {
    const { send, rows } = await setup();
    for (const n of order) assertEquals((await send(email(n))).status, 200);
    const t = await rows(TXNS);
    assertEquals(t.length, 1);
    assertEquals(t[0].is_sub, true);
    const s = await rows(
      "select merchant, amount_paise::int as amt, mandate_id, last_charged::text, next_due::text, active from public.subscriptions",
    );
    assertEquals(s, [{ merchant: "Anthropic", amt: 239900, mandate_id: "YiRGR5JMc7", last_charged: "2026-11-24", next_due: "2026-12-24", active: true }]);
  });
}

Deno.test("subscription next_due clamps to month end (Jan 31 → Feb 28)", async () => {
  const { send, rows } = await setup();
  const e = email("t4_emandate.txt", { gmail_id: "x-jan", received_at: "2027-01-31T10:00:00Z" });
  e.body_plain = e.body_plain.replace("24/11/2026", "31/01/2027");
  await send(e);
  assertEquals((await rows("select next_due::text from public.subscriptions"))[0].next_due, "2027-02-28");
});

Deno.test("unknown template → raw email kept as unparsed, no transaction", async () => {
  const { send, rows } = await setup();
  const res = await send({ gmail_id: "x-unk", received_at: "2026-11-15T10:00:00Z", subject: "Statement", body_plain: "Your statement is ready." });
  assertEquals((await res.json()).status, "unparsed");
  assertEquals((await rows("select parse_status, body from public.raw_emails"))[0], { parse_status: "unparsed", body: "Your statement is ready." });
  assertEquals((await rows("select count(*)::int as n from public.transactions"))[0].n, 0);
});

Deno.test("emails before 2026-11-01 IST are ignored", async () => {
  const { send, rows } = await setup();
  await send(email("t1_upi_debit.txt", { received_at: "2026-10-31T18:00:00Z" })); // 23:30 IST Oct 31
  assertEquals((await rows("select parse_status from public.raw_emails"))[0].parse_status, "ignored");
  assertEquals((await rows("select count(*)::int as n from public.transactions"))[0].n, 0);
});

Deno.test("payee rule (case-insensitive contains, longest wins) categorizes and confirms", async () => {
  const { db, send, rows } = await setup();
  await db.exec(`insert into public.payee_rules (match_text, category_id)
    select 'rhema', id from public.categories where name = 'Other'
    union all select 'Rhema Transport', id from public.categories where name = 'Transport'`);
  await send(email("t1_upi_debit.txt"));
  const t = await rows("select t.status, c.name from public.transactions t join public.categories c on c.id = t.category_id");
  assertEquals(t, [{ status: "confirmed", name: "Transport" }]);
});

Deno.test("reparse re-runs unparsed emails through current parsers", async () => {
  const { db, send, rows } = await setup();
  const e = email("t1_upi_debit.txt");
  // Simulates an email stored while its parser didn't exist yet.
  await db.query("select public.ingest_email($1, $2, $3, $4, null, null)", [e.gmail_id, e.received_at, e.subject, e.body_plain]);
  assertEquals((await rows("select count(*)::int as n from public.transactions"))[0].n, 0);
  const res = await send({ reparse: true });
  assertEquals(res.status, 200);
  assertEquals((await res.json()).count, 1);
  assertEquals((await rows("select count(*)::int as n from public.transactions"))[0].n, 1);
  assertEquals((await rows("select parse_status from public.raw_emails"))[0].parse_status, "parsed");
});

Deno.test("ping touches the database and stores nothing", async () => {
  const { send, rows } = await setup();
  const res = await send({ ping: true });
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true, raw_emails: 0 });
  assertEquals((await rows("select count(*)::int as n from public.raw_emails"))[0].n, 0);
  assertEquals((await send({ ping: true }, "wrong")).status, 401);
});

Deno.test("handler rejects wrong secret (401) and malformed payloads (400)", async () => {
  const { send, rows } = await setup();
  assertEquals((await send(email("t1_upi_debit.txt"), "wrong")).status, 401);
  assertEquals((await send({ gmail_id: "x" })).status, 400);
  assertEquals((await send({ ...email("t1_upi_debit.txt"), received_at: "not a date" })).status, 400);
  assertEquals((await rows("select count(*)::int as n from public.raw_emails"))[0].n, 0);
});

Deno.test("RLS: only the owner reads data; anon has no table access", async () => {
  const { db, send, rows } = await setup();
  await send(email("t1_upi_debit.txt"));
  await db.exec(`insert into auth.users values ('${OWNER}', 'me@x'), ('${STRANGER}', 'other@x');
    insert into public.app_owner (user_id) values ('${OWNER}');`);
  const countAs = async (sub: string) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${sub}', false);`);
    const n = (await rows("select count(*)::int as n from public.transactions"))[0].n;
    await db.exec("reset role;");
    return n;
  };
  assertEquals(await countAs(STRANGER), 0);
  assertEquals(await countAs(OWNER), 1);
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select * from public.transactions"));
  await assertRejects(() => db.query("select public.ingest_email('a', now(), 's', 'b', null, null)"));
  await db.exec("reset role;");
});
