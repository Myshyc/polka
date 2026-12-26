-- Полка: одна строка на фильм или книгу человека. gone значит «убрано с полки».
create table public.items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 120),
  status text not null check (status in ('plan', 'now', 'done', 'gone')),
  at bigint not null check (at > 0),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 16384),
  primary key (user_id, id)
);
alter table public.items enable row level security;
revoke all on public.items from anon, authenticated;
grant select, insert, update, delete on public.items to authenticated;
-- каждый видит и меняет только своё
create policy "own rows: read" on public.items for select to authenticated using ((select auth.uid()) = user_id);
create policy "own rows: add" on public.items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own rows: change" on public.items for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows: remove" on public.items for delete to authenticated using ((select auth.uid()) = user_id);
