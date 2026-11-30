// Who-owes-me: set_split() and the my-share trigger, on in-process Postgres.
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

Deno.test("set_split records who owes what and my share becomes the rest", async () => {
  const { split, share, owed } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }, { person: " Priya ", amount_paise: 20000 }]);
  assertEquals(await share(), 20000);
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
  assertEquals(await share(), 25000);
});

Deno.test("debts above the amount are rejected and nothing changes", async () => {
  const { split, share, owed } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }]);
  await assertRejects(() => split([{ person: "Rahul", amount_paise: 50000 }, { person: "Priya", amount_paise: 20000 }]));
  assertEquals(await owed(), [{ person: "Rahul", amt: 20000, settled: false }]);
  assertEquals(await share(), 40000);
});

Deno.test("an empty split clears open debts, restores my share and unflags the transaction", async () => {
  const { db, id, split, share } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }]);
  await split([]);
  assertEquals(await share(), 60000);
  assertEquals((await db.query<{ s: boolean }>(`select is_split as s from public.transactions where id = ${id}`)).rows[0].s, false);
});

Deno.test("changing a split transaction's amount keeps my share = amount minus debts", async () => {
  const { db, id, split, share } = await setup();
  await split([{ person: "Rahul", amount_paise: 20000 }]);
  await db.exec(`update public.transactions set amount_paise = 90000, my_share_paise = 90000 where id = ${id}`);
  assertEquals(await share(), 70000);
});

Deno.test("the owner can split under RLS; anon cannot call set_split", async () => {
  const { db, id, share } = await setup();
  await asUser(db, OWNER, () => db.query("select public.set_split($1, $2::jsonb)", [id, '[{"person":"Rahul","amount_paise":10000}]']));
  assertEquals(await share(), 50000);
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select public.set_split($1, '[]'::jsonb)", [id]));
  await db.exec("reset role;");
});
