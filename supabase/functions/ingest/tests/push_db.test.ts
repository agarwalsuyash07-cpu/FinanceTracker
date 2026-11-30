// push_subscriptions: the phone's push address, owner-only like every other table.
import { assertEquals, assertRejects } from "@std/assert";
import { asUser, freshDb, OWNER, STRANGER } from "./pg.ts";

async function setup() {
  const db = await freshDb();
  await db.exec(`insert into auth.users values ('${OWNER}', 'me@x'), ('${STRANGER}', 'x@y'); insert into public.app_owner values ('${OWNER}');`);
  return db;
}

const upsert = `insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://web.push.apple.com/abc', 'k', 'a')
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth`;

Deno.test("owner saves a subscription; re-saving the same endpoint updates it", async () => {
  const db = await setup();
  await asUser(db, OWNER, async () => {
    await db.exec(upsert);
    await db.exec(upsert);
  });
  assertEquals((await db.query("select count(*)::int as n from public.push_subscriptions")).rows, [{ n: 1 }]);
});

Deno.test("endpoint must be https", async () => {
  const db = await setup();
  await assertRejects(() => db.exec("insert into public.push_subscriptions values ('http://x', 'k', 'a')"));
});

Deno.test("strangers can't write and anon can't read", async () => {
  const db = await setup();
  await assertRejects(() => asUser(db, STRANGER, () => db.exec(upsert)));
  await db.exec("set role anon;");
  await assertRejects(() => db.query("select * from public.push_subscriptions"));
  await db.exec("reset role;");
});
