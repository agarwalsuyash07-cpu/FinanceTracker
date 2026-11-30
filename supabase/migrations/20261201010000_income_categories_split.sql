-- Step 1 (Dec rules): money-in categories and a split flag. Additive only.
alter table public.categories
  add column kind text not null default 'spend' check (kind in ('spend', 'income'));

insert into public.categories (name, emoji, sort, kind) values
  ('Allowance', '💰', 101, 'income'), ('Repayment', '🤝', 102, 'income'),
  ('Refund', '↩️', 103, 'income'), ('Other income', '💵', 104, 'income');

-- Marked at end of day; who owes what is entered on the Who-owes-me page (step 2).
alter table public.transactions add column is_split boolean not null default false;
