-- Web Push addresses for the installed app (one per device). Only the server (service role) sends.
create table public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%'),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy owner_all on public.push_subscriptions for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;
