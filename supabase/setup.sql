-- Csabagyöngye aktivitásnapló. Futtatás: Supabase → SQL Editor → ezt az egészet beilleszteni → Run.
-- A játék (anon kulcs) csak beírni tud; olvasni csak a bejelentkezett admin.

create table if not exists public.events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  played_at   timestamptz,
  device      text not null,
  nick        text,
  mode        text not null,
  game        text,
  topics      text[],
  n           smallint not null,
  ok          smallint not null,
  wrong       text[],
  secs        integer,
  constraint events_sane check (
    char_length(device) between 8 and 64
    and (nick is null or char_length(nick) between 1 and 40)
    and mode in ('kviz', 'kviz_beiros', 'np', 'ov')
    and (game is null or char_length(game) <= 80)
    and (topics is null or cardinality(topics) <= 40)
    and n between 1 and 60 and ok between 0 and n
    and (wrong is null or cardinality(wrong) <= 60)
    and (secs is null or secs between 0 and 86400)
  )
);
create index if not exists events_created_idx on public.events (created_at desc);

alter table public.events enable row level security;

drop policy if exists "jatek ir" on public.events;
create policy "jatek ir" on public.events for insert to anon with check (true);

drop policy if exists "admin olvas" on public.events;
create policy "admin olvas" on public.events for select to authenticated using (true);

drop policy if exists "admin torol" on public.events;
create policy "admin torol" on public.events for delete to authenticated using (true);

grant insert on public.events to anon;
grant select, delete on public.events to authenticated;
