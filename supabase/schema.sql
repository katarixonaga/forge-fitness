-- FORGE sync table. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- One row per record; Row Level Security makes every row visible only to its owner.

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         text        not null,
  type       text        not null,
  date       text,
  source     text,
  data       jsonb       not null default '{}'::jsonb,
  updated_at bigint      not null,               -- client clock, ms epoch (last-write-wins)
  deleted    boolean     not null default false, -- tombstone so deletes sync
  server_ts  timestamptz not null default now(), -- server clock, used as the pull cursor
  primary key (user_id, id)
);

create index if not exists records_user_server_ts on public.records (user_id, server_ts);

alter table public.records enable row level security;

-- Newer Supabase projects do not grant table access to the API roles automatically.
-- Signed-in users may touch the table (RLS below limits them to their own rows);
-- signed-out visitors get nothing.
grant select, insert, update, delete on public.records to authenticated;
revoke all on public.records from anon;

drop policy if exists "own rows select" on public.records;
drop policy if exists "own rows insert" on public.records;
drop policy if exists "own rows update" on public.records;
drop policy if exists "own rows delete" on public.records;
create policy "own rows select" on public.records for select to authenticated using ((select auth.uid()) = user_id);
create policy "own rows insert" on public.records for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own rows update" on public.records for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows delete" on public.records for delete to authenticated using ((select auth.uid()) = user_id);

-- Keep the newer version when two devices write the same record, and stamp server_ts.
create or replace function public.records_lww() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return old;              -- older write loses, row stays as it was
  end if;
  -- A device whose clock runs far ahead must not win forever: cap at server time + 2 min.
  new.updated_at := least(new.updated_at, (extract(epoch from clock_timestamp()) * 1000)::bigint + 120000);
  new.server_ts := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_lww on public.records;
create trigger records_lww before insert or update on public.records
for each row execute function public.records_lww();
