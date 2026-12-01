-- Bug fix: a debt can exist without a transaction (e.g. owed from before tracking began).
alter table public.owed alter column transaction_id drop not null;
alter table public.owed add column note text;
-- tg_owed_my_share needs no change: with transaction_id null on both old and new, `id in (null, null)` updates nothing.
-- set_split only touches rows with its own transaction_id. RLS (owner_all) and the anon revoke from init still apply.
