-- JIIM: cloud backup and sync table.
-- Paste this whole file into Supabase > SQL Editor > New query, then click Run.

create table if not exists public.records (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tbl        text not null,
  id         text not null,
  data       jsonb not null,
  updated_at bigint not null,
  deleted    boolean not null default false,
  server_ts  timestamptz not null default clock_timestamp(),
  primary key (user_id, tbl, id)
);

create index if not exists records_user_ts on public.records (user_id, server_ts);

-- every insert or update gets a fresh, unique server timestamp so other devices can pull changes
create or replace function public.records_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_ts := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();

-- only the signed-in owner can read or write their rows
alter table public.records enable row level security;

drop policy if exists "own rows" on public.records;
create policy "own rows" on public.records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- tiny function the keep-alive job calls so the free project is never paused for inactivity (reads nothing private: RLS hides all rows from anon)
create or replace function public.keepalive() returns int
language sql security invoker set search_path = '' as $$ select coalesce((select 1 from public.records limit 1), 1) $$;
grant execute on function public.keepalive() to anon;

-- ---------------------------------------------------------------------------
-- Multi-user: every account gets its own rows above. This table caps how many
-- AI requests each person can make per day so one account cannot drain the key.
-- ---------------------------------------------------------------------------

create table if not exists public.ai_usage (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day     date not null default (now() at time zone 'utc')::date,
  count   int  not null default 0,
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;

drop policy if exists "own usage" on public.ai_usage;
create policy "own usage" on public.ai_usage
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.ai_use(max_per_day int default 40)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare n int;
begin
  insert into public.ai_usage (user_id, day, count)
  values ((select auth.uid()), (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set count = public.ai_usage.count + 1
  returning public.ai_usage.count into n;
  if n > max_per_day then return -1; end if;
  return n;
end $$;

grant execute on function public.ai_use(int) to authenticated;
