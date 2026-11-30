// month_budgets: one total per IST month, owner-only like every other table.
import { assertEquals, assertRejects } from "@std/assert";
import { asUser, freshDb, OWNER, STRANGER } from "./pg.ts";

async function setup() {
  const db = await freshDb();
  await db.exec(`insert into auth.users values ('${OWNER}', 'me@x'), ('${STRANGER}', 'x@y'); insert into public.app_owner values ('${OWNER}');`);
  return db;
}

Deno.test("owner saves a monthly total and per-category limits", async () => {
  const db = await setup();
  await asUser(db, OWNER, async () => {
    await db.exec(`insert into public.month_budgets (month, total_paise) values ('2026-12-01', 1500000)
      on conflict (month) do update set total_paise = excluded.total_paise`);
    await db.exec(`insert into public.budgets (category_id, month, limit_paise) values (1, '2026-12-01', 350000)`);
  });
  const rows = (await db.query("select month::text, total_paise::int as t from public.month_budgets")).rows;
  assertEquals(rows, [{ month: "2026-12-01", t: 1500000 }]);
});

Deno.test("a month must be the 1st and a total must be positive", async () => {
  const db = await setup();
  await assertRejects(() => db.exec("insert into public.month_budgets values ('2026-12-05', 1000)"));
  await assertRejects(() => db.exec("insert into public.month_budgets values ('2026-12-01', 0)"));
});

Deno.test("strangers see nothing and anon cannot read", async () => {
  const db = await setup();
  await db.exec("insert into public.month_budgets values ('2026-12-01', 1500000)");
  const n = await asUser(db, STRANGER, async () => (await db.query<{ n: number }>("select count(*)::int as n from public.month_budgets")).rows[0].n);
  assertEquals(n, 0);
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select * from public.month_budgets"));
  await db.exec("reset role;");
});
