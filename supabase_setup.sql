-- Run this entire script in Supabase Dashboard > SQL Editor.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 1 and 32),
  body text not null check (char_length(body) between 1 and 1000),
  is_admin boolean not null default false,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.messages enable row level security;
grant select, insert on public.messages to anon, authenticated;
drop policy if exists "Anyone can read messages" on public.messages;
create policy "Anyone can read messages" on public.messages for select to anon, authenticated using (true);
drop policy if exists "Guests can post non-admin messages" on public.messages;
create policy "Guests can post non-admin messages" on public.messages for insert to anon with check (is_admin = false and user_id is null);
drop policy if exists "Signed-in admins can post admin messages" on public.messages;
create policy "Signed-in admins can post admin messages" on public.messages for insert to authenticated with check (
  is_admin = true and user_id = auth.uid()
  and exists (select 1 from public.chat_admins a where a.user_id = auth.uid())
);
create table if not exists public.chat_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.chat_admins enable row level security;
-- No public policies on chat_admins. Admin membership is managed only in SQL editor.
-- Enable Realtime for messages (safe to run once; ignore duplicate publication error).
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
when others then
  if sqlstate <> '42710' then raise; end if;
end $$;
