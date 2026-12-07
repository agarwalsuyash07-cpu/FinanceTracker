// Who-owes-me: set_split() and settle_debt(), on in-process Postgres. A tracker only: my_share is never rewritten.
import { assertEquals, assertRejects } from "@std/assert";
import { asUser, freshDb, OWNER } from "./pg.ts";

async function setup(amount = 60000) {
  const db = await freshDb();
  await db.exec(`insert into auth.users values ('${OWNER}', 'me@x'); insert into public.app_owner values ('${OWNER}');`);
  const id = (await db.query<{ id: number }>(
    `insert into public.transactions (account_id, direction, amount_paise, occurred_at, payee, status, source, is_split)
     values (1, 'debit', ${amount}, '2026-12-02T10:00:00Z', 'PIZZA PLACE', 'confirmed', 'email', true) returning id`,
  )).rows[0].id;
  const split = (people: { person: string; amount_paise: number }[]) =>
    db.query("select public.set_split($1, $2::jsonb)", [id, JSON.stringify(people)]);
  const share = async () =>
    (await db.query<{ s: number }>(`select my_share_paise::int as s from public.transactions where id = ${id}`)).rows[0].s;
  const owed = async () =>
    (await db.query(`select person, amount_paise::int as amt, settled_at is not null as settled from public.owed where transaction_id = ${id} order by person`)).rows;
  return { db, id, split, share, owed };
}

Deno.test("set_split records who owes what and leaves my_share alone", async () => {
  const { split, share, owed } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }, { person: " Priya ", amount_paise: 20000 }]);
  assertEquals(await share(), 60000);
  assertEquals(await owed(), [
    { person: "Priya", amt: 20000, settled: false },
    { person: "Rahul", amt: 20000, settled: false },
  ]);
});

Deno.test("set_split replaces open debts but keeps settled ones", async () => {
  const { db, id, split, share, owed } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }, { person: "Priya", amount_paise: 20000 }]);
  await db.exec(`update public.owed set settled_at = now() where transaction_id = ${id} and person = 'Rahul'`);
  await split([{ person: "Priya", amount_paise: 15000 }]);
  assertEquals(await owed(), [
    { person: "Priya", amt: 15000, settled: false },
    { person: "Rahul", amt: 20000, settled: true },
  ]);
  assertEquals(await share(), 60000);
});

Deno.test("debts above the amount are rejected and nothing changes", async () => {
  const { split, share, owed } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }]);
  await assertRejects(() => split([{ person: "Rahul", amount_paise: 50000 }, { person: "Priya", amount_paise: 20000 }]));
  assertEquals(await owed(), [{ person: "Rahul", amt: 20000, settled: false }]);
  assertEquals(await share(), 60000);
});

Deno.test("an empty split clears open debts and unflags the transaction", async () => {
  const { db, id, split, share } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }]);
  await split([]);
  assertEquals(await share(), 60000);
  assertEquals((await db.query<{ s: boolean }>(`select is_split as s from public.transactions where id = ${id}`)).rows[0].s, false);
});

Deno.test("a split payment's amount can be lowered; nothing rewrites my_share", async () => {
  const { db, id, split, share } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }]);
  await db.exec(`update public.transactions set amount_paise = 30000 where id = ${id}`);
  assertEquals(await share(), 60000);
});

Deno.test("the owner can split under RLS; anon cannot call set_split", async () => {
  const { db, id, share } = await setup();
  await asUser(db, OWNER, () => db.query("select public.set_split($1, $2::jsonb)", [id, '[{"person":"Rahul","amount_paise":10000}]']));
  assertEquals((await db.query("select count(*)::int as n from public.owed")).rows, [{ n: 1 }]);
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select public.set_split($1, '[]'::jsonb)", [id]));
  await db.exec("reset role;");
});

Deno.test("a debt added by hand has no transaction, groups with the person's other debts and changes no my_share", async () => {
  const { db, split, share } = await setup();
  await split([{ person: "Shikhar", amount_paise: 30000 }]);
  const before = (await db.query("select id, my_share_paise from public.transactions order by id")).rows;
  await asUser(db, OWNER, () =>
    db.query("insert into public.owed (person, amount_paise, note) values (' shikhar ', 14000, 'Before December')"));
  assertEquals(await share(), 60000);
  assertEquals((await db.query("select id, my_share_paise from public.transactions order by id")).rows, before);
  assertEquals((await db.query(
    `select lower(trim(person)) as p, sum(amount_paise)::int as total from public.owed where settled_at is null group by 1`,
  )).rows, [{ p: "shikhar", total: 44000 }]);
  // Editing and deleting a hand-added debt touches no transaction either.
  await db.exec("update public.owed set amount_paise = 15000 where transaction_id is null");
  await db.exec("delete from public.owed where transaction_id is null");
  assertEquals((await db.query("select id, my_share_paise from public.transactions order by id")).rows, before);
});

Deno.test("anon cannot read or add debts", async () => {
  const { db } = await setup();
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select * from public.owed"));
  await assertRejects(() => db.query("insert into public.owed (person, amount_paise) values ('X', 100)"));
  await db.exec("reset role;");
});

Deno.test("settle_debt marks a whole debt paid back, with no payment linked", async () => {
  const { db, id, split, share } = await setup();
  await split([{ person: "Shikhar", amount_paise: 30000 }]);
  const debt = (await db.query<{ id: number }>(`select id from public.owed where transaction_id = ${id}`)).rows[0].id;
  await asUser(db, OWNER, () => db.query("select public.settle_debt($1, $2)", [debt, 30000]));
  assertEquals((await db.query(`select amount_paise::int as amt, settled_at is not null as settled, settled_txn_id from public.owed`)).rows,
    [{ amt: 30000, settled: true, settled_txn_id: null }]);
  assertEquals(await share(), 60000);
  await assertRejects(() => db.query("select public.settle_debt($1, $2)", [debt, 30000])); // already paid back
});

Deno.test("settle_debt on part of a debt splits off a paid-back row; my_share is unchanged", async () => {
  const { db, id, split, share } = await setup();
  await split([{ person: "Shikhar", amount_paise: 30000 }]);
  const debt = (await db.query<{ id: number }>(`select id from public.owed where transaction_id = ${id}`)).rows[0].id;
  await db.query("select public.settle_debt($1, $2)", [debt, 20000]);
  assertEquals((await db.query(
    `select transaction_id::int as t, person, amount_paise::int as amt, settled_at is not null as settled from public.owed order by settled, id`,
  )).rows, [
    { t: id, person: "Shikhar", amt: 10000, settled: false },
    { t: id, person: "Shikhar", amt: 20000, settled: true },
  ]);
  assertEquals(await share(), 60000);
});

Deno.test("settle_debt keeps the note on a hand-added debt and rejects amounts outside 1..open", async () => {
  const { db } = await setup();
  const debt = (await db.query<{ id: number }>(
    "insert into public.owed (person, amount_paise, note) values ('Shikhar', 14000, 'Before December') returning id",
  )).rows[0].id;
  await assertRejects(() => db.query("select public.settle_debt($1, $2)", [debt, 0]));
  await assertRejects(() => db.query("select public.settle_debt($1, $2)", [debt, 14001]));
  await db.query("select public.settle_debt($1, $2)", [debt, 4000]);
  assertEquals((await db.query(`select amount_paise::int as amt, note, settled_at is not null as settled from public.owed order by settled`)).rows, [
    { amt: 10000, note: "Before December", settled: false },
    { amt: 4000, note: "Before December", settled: true },
  ]);
});

Deno.test("anon cannot call settle_debt", async () => {
  const { db } = await setup();
  const debt = (await db.query<{ id: number }>("insert into public.owed (person, amount_paise) values ('X', 100) returning id")).rows[0].id;
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select public.settle_debt($1, $2)", [debt, 100]));
  await db.exec("reset role;");
});

Deno.test("Lent is a spend category after Other; lending the whole amount leaves my_share alone", async () => {
  const { db, id, split, share } = await setup(30000);
  const cats = (await db.query<{ name: string; kind: string; emoji: string }>(
    "select name, kind, emoji from public.categories where kind = 'spend' order by sort desc limit 2",
  )).rows;
  assertEquals(cats.map((c) => c.name), ["Lent", "Other"]);
  assertEquals(cats[0], { name: "Lent", kind: "spend", emoji: "💸" });
  await db.exec(`update public.transactions set category_id = (select id from public.categories where name = 'Lent') where id = ${id}`);
  await split([{ person: "Shikhar", amount_paise: 30000 }]);
  assertEquals(await share(), 30000);
});

Deno.test("a hand-added debt keeps its lending date, and a part payback copies it to the paid row", async () => {
  const { db } = await setup();
  const debt = (await db.query<{ id: number }>(
    "insert into public.owed (person, amount_paise, note, lent_on) values ('Shikhar', 14000, 'Before December', '2026-11-20') returning id",
  )).rows[0].id;
  await db.query("select public.settle_debt($1, $2)", [debt, 4000]);
  assertEquals((await db.query(`select amount_paise::int as amt, lent_on::text, settled_at is not null as settled from public.owed order by settled`)).rows, [
    { amt: 10000, lent_on: "2026-11-20", settled: false },
    { amt: 4000, lent_on: "2026-11-20", settled: true },
  ]);
});
