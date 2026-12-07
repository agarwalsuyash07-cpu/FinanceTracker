// Migration spent_rule: offsets_spent, the Income rename, account_balances and BALANCE ingest.
import { assertEquals, assertRejects } from "@std/assert";
import { handle } from "../handler.ts";
import { loadFixture } from "./fixtures.ts";
import { asUser, freshDb, OWNER, STRANGER } from "./pg.ts";

const MIGRATION = "20261207000000_spent_rule.sql";

Deno.test("Income is the only category that doesn't offset Spent; Allowance is gone", async () => {
  const db = await freshDb();
  const rows = (await db.query<{ id: number; name: string; kind: string; offsets_spent: boolean }>(
    "select id::int, name, kind, offsets_spent from public.categories where kind = 'income' order by sort",
  )).rows;
  assertEquals(rows, [
    { id: 14, name: "Repayment", kind: "income", offsets_spent: true },
    { id: 15, name: "Refund", kind: "income", offsets_spent: true },
    { id: 16, name: "Income", kind: "income", offsets_spent: false },
  ]);
  assertEquals((await db.query("select count(*)::int as n from public.categories where not offsets_spent")).rows, [{ n: 1 }]);
});

Deno.test("the migration refuses to run if Other income has transactions", async () => {
  const db = await freshDb(MIGRATION);
  await db.exec(`insert into public.transactions (account_id, direction, amount_paise, occurred_at, status, source, category_id)
    values (1, 'credit', 5000, now(), 'confirmed', 'manual', 16)`);
  const sql = Deno.readTextFileSync(new URL(`../../../migrations/${MIGRATION}`, import.meta.url));
  await assertRejects(() => db.exec(sql), Error, "has transactions");
});

Deno.test("the owed triggers are gone, so a debt never rewrites my_share", async () => {
  const db = await freshDb();
  const n = (await db.query<{ n: number }>(
    "select count(*)::int as n from pg_trigger where tgname in ('owed_my_share', 'amount_my_share')",
  )).rows[0].n;
  assertEquals(n, 0);
});

Deno.test("balance anchors are owner-only; anon can't read them", async () => {
  const db = await freshDb();
  await db.exec(`insert into auth.users values ('${OWNER}', 'me@x'), ('${STRANGER}', 'x@y'); insert into public.app_owner values ('${OWNER}');`);
  await asUser(db, OWNER, () =>
    db.exec("insert into public.account_balances (account_id, as_of, balance_paise, source) values (3, now(), 50000, 'manual')"));
  const seen = (sub: string) => asUser(db, sub, async () => (await db.query<{ n: number }>("select count(*)::int as n from public.account_balances")).rows[0].n);
  assertEquals(await seen(OWNER), 1);
  assertEquals(await seen(STRANGER), 0);
  await assertRejects(() => db.exec("insert into public.account_balances (account_id, as_of, balance_paise, source) values (3, now(), 1, 'guess')"));
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select * from public.account_balances"));
  await db.exec("reset role;");
});

Deno.test("a BALANCE email becomes an anchor at its arrival time on the savings account, once", async () => {
  const db = await freshDb();
  const f = loadFixture("balance_live.txt");
  const ingest = async (_e: unknown, parsed: unknown, error: string | null) =>
    (await db.query<{ r: unknown }>("select public.ingest_email($1, $2, $3, $4, $5::jsonb, $6) as r", [
      f.gmail_id, f.received_at, f.subject, f.body, parsed ? JSON.stringify(parsed) : null, error,
    ])).rows[0].r;
  const deps = { secret: "s", ingest, listReparse: async () => [], ping: async () => 0, remind: async () => ({}) };
  const body = { gmail_id: f.gmail_id, received_at: f.received_at, subject: f.subject, body_plain: f.body };
  for (let i = 0; i < 2; i++) {
    const res = await handle(new Request("http://x", { method: "POST", headers: { "x-ingest-secret": "s" }, body: JSON.stringify(body) }), deps);
    assertEquals(res.status, 200);
  }
  const rows = (await db.query(
    `select a.type, a.last4, b.balance_paise::int as bal, b.source, to_json(b.as_of) #>> '{}' as as_of
     from public.account_balances b join public.accounts a on a.id = b.account_id`,
  )).rows;
  assertEquals(rows, [{ type: "savings", last4: "9966", bal: 1877037, source: "email", as_of: "2026-12-05T02:12:50+00:00" }]);
  assertEquals((await db.query("select parse_status, template from public.raw_emails")).rows, [{ parse_status: "parsed", template: "BALANCE" }]);
  assertEquals((await db.query("select count(*)::int as n from public.transactions")).rows, [{ n: 0 }]);
});
