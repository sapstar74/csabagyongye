-- Csabagyöngye aktivitásnapló. Futtatás: Supabase → SQL Editor → ezt az egészet beilleszteni → Run.
-- A játék (publishable/anon kulcs) csak beírni tud; olvasni és törölni csak a private.stat_admins
-- táblában felvett felhasználó, akkor is, ha valaki más regisztrálna a projektbe.

create table if not exists public.events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  played_at   timestamptz,
  device      text not null,
  nick        text,
  ip          inet,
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

-- Az IP-címet a szerver tölti ki a kérés fejléceiből; a kliens nem írhatja (oszlopszintű jog).
create or replace function public.events_set_ip() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare h json; v text;
begin
  begin
    h := current_setting('request.headers', true)::json;
  exception when others then h := null;
  end;
  v := coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip', split_part(h ->> 'x-forwarded-for', ',', 1));
  begin
    new.ip := nullif(trim(v), '')::inet;
  exception when others then new.ip := null;
  end;
  new.created_at := now();
  return new;
end $$;
revoke execute on function public.events_set_ip() from public, anon, authenticated;
drop trigger if exists events_set_ip on public.events;
create trigger events_set_ip before insert on public.events for each row execute function public.events_set_ip();

-- Admin felhasználók: az Authentication → Users-ben létrehozott fiók kerül ide (lásd README).
-- A private séma nincs kitéve az API-ra, így ez a tábla és a függvény kívülről nem érhető el.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create table if not exists private.stat_admins (user_id uuid primary key references auth.users (id) on delete cascade);
alter table private.stat_admins enable row level security;

create or replace function private.is_stat_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.stat_admins where user_id = (select auth.uid()))
$$;
revoke all on function private.is_stat_admin() from public, anon;
grant execute on function private.is_stat_admin() to authenticated;

alter table public.events enable row level security;

drop policy if exists "jatek ir" on public.events;
create policy "jatek ir" on public.events for insert to anon, authenticated with check (true);

drop policy if exists "admin olvas" on public.events;
create policy "admin olvas" on public.events for select to authenticated using ((select private.is_stat_admin()));

drop policy if exists "admin torol" on public.events;
create policy "admin torol" on public.events for delete to authenticated using ((select private.is_stat_admin()));

revoke all on public.events from anon, authenticated;
grant insert (played_at, device, nick, mode, game, topics, n, ok, wrong, secs) on public.events to anon, authenticated;
grant select, delete on public.events to authenticated;

-- IP-cím → hely és szolgáltató gyorsítótár: az aktivitás oldal tölti fel (ipwho.is / freeipapi.com),
-- így minden címet csak egyszer kell lekérdezni. Csak az admin olvashatja és írhatja.
create table if not exists public.ip_info (
  ip            inet primary key,
  country       text,
  country_code  text,
  region        text,
  city          text,
  isp           text,
  org           text,
  source        text,
  looked_up_at  timestamptz not null default now()
);
alter table public.ip_info enable row level security;
revoke all on public.ip_info from anon, authenticated;
grant select, insert, update, delete on public.ip_info to authenticated;
drop policy if exists "admin ipinfo olvas" on public.ip_info;
create policy "admin ipinfo olvas" on public.ip_info for select to authenticated using ((select private.is_stat_admin()));
drop policy if exists "admin ipinfo ir" on public.ip_info;
create policy "admin ipinfo ir" on public.ip_info for insert to authenticated with check ((select private.is_stat_admin()));
drop policy if exists "admin ipinfo modosit" on public.ip_info;
create policy "admin ipinfo modosit" on public.ip_info for update to authenticated using ((select private.is_stat_admin())) with check ((select private.is_stat_admin()));
drop policy if exists "admin ipinfo torol" on public.ip_info;
create policy "admin ipinfo torol" on public.ip_info for delete to authenticated using ((select private.is_stat_admin()));
