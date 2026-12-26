// mark_transfer(): a payment becomes a transfer, with the cash side of a withdrawal, in one transaction.
import { assertEquals, assertRejects } from "@std/assert";
import { asUser, freshDb, OWNER, STRANGER } from "./pg.ts";

const SAVINGS = 1, CASH = 3;

async function setup(direction = "debit") {
  const db = await freshDb();
  await db.exec(`insert into auth.users values ('${OWNER}', 'me@x'), ('${STRANGER}', 'x@x'); insert into public.app_owner values ('${OWNER}');`);
  const id = (await db.query<{ id: number }>(
    `insert into public.transactions (account_id, direction, amount_paise, occurred_at, payee, category_id, source, is_split)
     values (${SAVINGS}, '${direction}', 200000, '2026-12-02T10:00:00Z', 'ATM', 1, 'email', true) returning id`,
  )).rows[0].id;
  const mark = (cash: number | null = null) => db.query("select public.mark_transfer($1, $2)", [id, cash]);
  const payment = async () =>
    (await db.query(`select status, category_id::int as cat, is_transfer, is_split from public.transactions where id = ${id}`)).rows[0];
  const cashRows = async () =>
    (await db.query(
      `select account_id::int as account, direction, amount_paise::int as amt, occurred_at, note, source, status, is_transfer
       from public.transactions where upi_ref = 'cash:${id}'`,
    )).rows;
  return { db, id, mark, payment, cashRows };
}

const UNTOUCHED = { status: "pending", cat: 1, is_transfer: false, is_split: true };
const MARKED = { status: "confirmed", cat: null, is_transfer: true, is_split: false };
const cashRow = (amt: number) => ({
  account: CASH, direction: "credit", amt, occurred_at: new Date("2026-12-02T10:00:00Z"), note: "From savings",
  source: "manual", status: "confirmed", is_transfer: true,
});

Deno.test("mark_transfer writes the transfer and its cash side once, from the stored amount and time", async () => {
  const { db, id, mark, payment, cashRows } = await setup();
  await mark(CASH);
  await mark(CASH);
  assertEquals(await payment(), MARKED);
  assertEquals(await cashRows(), [cashRow(200000)]);
  await db.exec(`update public.transactions set amount_paise = 150000 where id = ${id}`);
  await mark(CASH);
  assertEquals(await cashRows(), [cashRow(150000)]);
});

Deno.test("mark_transfer without a cash account takes back the cash side", async () => {
  const { mark, payment, cashRows } = await setup();
  await mark(CASH);
  await mark();
  await mark();
  assertEquals(await payment(), MARKED);
  assertEquals(await cashRows(), []);
});

Deno.test("mark_transfer changes nothing when the cash row can't be written", async () => {
  const { db, mark, payment, cashRows } = await setup();
  await db.exec("alter table public.transactions add constraint no_cash check (upi_ref not like 'cash:%')");
  await assertRejects(() => mark(CASH), Error, "no_cash");
  assertEquals(await payment(), UNTOUCHED);
  assertEquals(await cashRows(), []);
});

Deno.test("mark_transfer only adds cash for a debit, into a cash account", async () => {
  const debit = await setup();
  await assertRejects(() => debit.mark(SAVINGS), Error, "cash account");
  await assertRejects(() => debit.mark(999), Error, "cash account");
  assertEquals(await debit.payment(), UNTOUCHED);
  const credit = await setup("credit");
  await assertRejects(() => credit.mark(CASH), Error, "money out");
  assertEquals(await credit.payment(), UNTOUCHED);
  await credit.mark(); // money in from my own account is still a transfer
  assertEquals(await credit.payment(), MARKED);
  await assertRejects(() => credit.db.query("select public.mark_transfer(999999)"), Error, "no payment");
});

Deno.test("mark_transfer: the owner can under RLS, a stranger changes nothing", async () => {
  const { db, mark, payment, cashRows } = await setup();
  await assertRejects(() => asUser(db, STRANGER, () => mark(CASH)), Error, "no payment");
  assertEquals(await payment(), UNTOUCHED);
  assertEquals(await cashRows(), []);
  await asUser(db, OWNER, () => mark(CASH));
  assertEquals(await payment(), MARKED);
  assertEquals(await cashRows(), [cashRow(200000)]);
});

Deno.test("a payment that stops being a transfer, or is deleted, takes only its own cash side with it", async () => {
  const { db, id, mark, payment, cashRows } = await setup();
  const other = (await db.query<{ id: number }>(
    `insert into public.transactions (account_id, direction, amount_paise, occurred_at, source) values (${SAVINGS}, 'debit', 500, now(), 'email') returning id`,
  )).rows[0].id;
  await db.query("select public.mark_transfer($1, $2)", [other, CASH]);
  const left = async () => (await db.query<{ n: number }>(`select count(*)::int as n from public.transactions where upi_ref = 'cash:${other}'`)).rows[0].n;

  await mark(CASH);
  await asUser(db, OWNER, () => db.query(`update public.transactions set note = 'x', is_transfer = true where id = ${id}`));
  assertEquals(await cashRows(), [cashRow(200000)]); // an ordinary edit keeps it
  await asUser(db, OWNER, () => db.query(`update public.transactions set is_transfer = false, category_id = 1 where id = ${id}`));
  assertEquals(await cashRows(), []);
  assertEquals(await payment(), { ...MARKED, cat: 1, is_transfer: false });

  await mark(CASH);
  await asUser(db, OWNER, () => db.query(`delete from public.transactions where id = ${id}`));
  assertEquals(await cashRows(), []);
  assertEquals(await left(), 1);
});

Deno.test("anon cannot execute mark_transfer, set_split or settle_debt; the signed-in owner can", async () => {
  const { db } = await setup();
  for (const fn of ["mark_transfer(bigint,bigint)", "set_split(bigint,jsonb)", "settle_debt(bigint,bigint)"]) {
    const { rows } = await db.query(
      `select has_function_privilege('anon', 'public.${fn}', 'execute') as anon,
              has_function_privilege('authenticated', 'public.${fn}', 'execute') as auth`,
    );
    assertEquals(rows, [{ anon: false, auth: true }], fn);
  }
});
