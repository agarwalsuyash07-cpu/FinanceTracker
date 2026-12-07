// In-process Postgres (PGlite) with every migration applied, plus stand-ins for what Supabase provides.
import { PGlite } from "@electric-sql/pglite";

export const OWNER = "11111111-1111-1111-1111-111111111111";
export const STRANGER = "22222222-2222-2222-2222-222222222222";

const PRELUDE = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
`;

// `before` stops at the first migration whose file name sorts at or after it (to test a migration's guards).
export async function freshDb(before = "~") {
  const db = new PGlite();
  await db.exec(PRELUDE);
  const dir = new URL("../../../migrations/", import.meta.url);
  const files = [...Deno.readDirSync(dir)].map((e) => e.name).filter((n) => n.endsWith(".sql") && n < before).sort();
  for (const f of files) await db.exec(Deno.readTextFileSync(new URL(f, dir)));
  return db;
}

// Runs fn as the signed-in user `sub` (RLS applies), then returns to the superuser.
export async function asUser<T>(db: PGlite, sub: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${sub}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role;");
  }
}
