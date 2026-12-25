// Migration payee_rules_direction: a rule only files payments going the same way (debit or credit).
import { assertEquals, assertRejects } from "@std/assert";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, freshDb, OWNER, STRANGER } from "./pg.ts";

const MIGRATION = "20261225000000_payee_rules_direction.sql";

const rule = (db: PGlite, match: string, category: string, direction: string) =>
  db.query(
    "insert into public.payee_rules (match_text, category_id, direction) select $1, id, $3 from public.categories where name = $2",
    [match, category, direction],
  );

// Ingests one UPI payment and returns how it was filed.
async function pay(db: PGlite, direction: string, payee: string) {
  const id = crypto.randomUUID();
  const parsed = {
    template: direction === "debit" ? "UPI_DEBIT" : "UPI_CREDIT", account_type: "savings", last4: "9966",
    direction, amount_paise: 1000, payee, upi_ref: id, occurred_at: "2026-12-10T10:00:00Z",
  };
  const r = (await db.query<{ r: { transaction_id: number } }>(
    "select public.ingest_email($1, '2026-12-10T10:00:00Z', 's', 'b', $2::jsonb) as r",
    [id, JSON.stringify(parsed)],
  )).rows[0].r;
  return (await db.query<{ name: string | null; status: string }>(
    "select c.name, t.status from public.transactions t left join public.categories c on c.id = t.category_id where t.id = $1",
    [r.transaction_id],
  )).rows[0];
}

const RULES = `select r.match_text, r.direction, c.name from public.payee_rules r
  join public.categories c on c.id = r.category_id order by r.match_text, r.direction`;

Deno.test("a credit rule leaves a debit from the same payee unsorted, and the other way round", async () => {
  const db = await freshDb();
  await rule(db, "asha", "Repayment", "credit");
  await rule(db, "ravi", "Food", "debit");
  assertEquals(await pay(db, "debit", "ASHA K"), { name: null, status: "pending" });
  assertEquals(await pay(db, "credit", "RAVI M"), { name: null, status: "pending" });
});

Deno.test("one payee can have a rule per direction and each applies", async () => {
  const db = await freshDb();
  await rule(db, "asha", "Food", "debit");
  await rule(db, "asha", "Repayment", "credit");
  assertEquals(await pay(db, "debit", "ASHA K"), { name: "Food", status: "confirmed" });
  assertEquals(await pay(db, "credit", "ASHA K"), { name: "Repayment", status: "confirmed" });
});

Deno.test("longest match wins within a direction; a longer rule the other way is skipped", async () => {
  const db = await freshDb();
  await rule(db, "asha", "Other", "debit");
  await rule(db, "asha k", "Food", "debit");
  await rule(db, "asha kumari", "Repayment", "credit");
  assertEquals(await pay(db, "debit", "ASHA KUMARI"), { name: "Food", status: "confirmed" });
});

Deno.test("upsert on (match_text, direction) replaces only that direction's rule", async () => {
  const db = await freshDb();
  await db.exec(`insert into auth.users values ('${OWNER}', 'me@x'); insert into public.app_owner values ('${OWNER}');`);
  await rule(db, "asha", "Repayment", "credit");
  const upsert = (category: string) =>
    asUser(db, OWNER, () =>
      db.query(
        `insert into public.payee_rules (match_text, category_id, direction)
         select 'asha', id, 'debit' from public.categories where name = $1
         on conflict (match_text, direction) do update set category_id = excluded.category_id`,
        [category],
      ));
  await upsert("Food");
  await upsert("Transport");
  assertEquals((await db.query(RULES)).rows, [
    { match_text: "asha", direction: "credit", name: "Repayment" },
    { match_text: "asha", direction: "debit", name: "Transport" },
  ]);
});

Deno.test("existing rules get their direction from the category kind; new ones must give it", async () => {
  const db = await freshDb(MIGRATION);
  await db.exec(`insert into public.payee_rules (match_text, category_id)
    select 'swiggy', id from public.categories where name = 'Food'
    union all select 'asha', id from public.categories where name = 'Repayment'`);
  await db.exec(Deno.readTextFileSync(new URL(`../../../migrations/${MIGRATION}`, import.meta.url)));
  assertEquals((await db.query(RULES)).rows, [
    { match_text: "asha", direction: "credit", name: "Repayment" },
    { match_text: "swiggy", direction: "debit", name: "Food" },
  ]);
  await assertRejects(() => db.exec("insert into public.payee_rules (match_text, category_id) values ('x', 1)"), Error, "direction");
  await assertRejects(() => rule(db, "x", "Food", "sideways"), Error, "check constraint");
});

Deno.test("payee rules stay owner-only; anon can't read or write them", async () => {
  const db = await freshDb();
  await db.exec(`insert into auth.users values ('${OWNER}', 'me@x'), ('${STRANGER}', 'x@y'); insert into public.app_owner values ('${OWNER}');`);
  await rule(db, "asha", "Food", "debit");
  await asUser(db, STRANGER, async () => {
    assertEquals((await db.query("select * from public.payee_rules")).rows, []);
    await assertRejects(
      () => db.exec("insert into public.payee_rules (match_text, category_id, direction) values ('ravi', 1, 'debit')"),
      Error,
      "row-level security",
    );
    await db.exec("update public.payee_rules set direction = 'credit'; delete from public.payee_rules;");
  });
  assertEquals((await db.query(RULES)).rows, [{ match_text: "asha", direction: "debit", name: "Food" }]);
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select * from public.payee_rules"), Error, "permission denied");
  await assertRejects(() => rule(db, "ravi", "Food", "debit"), Error, "permission denied");
  await db.exec("reset role;");
});
