-- PickUp Game Day — initial schema
-- Run once in Supabase → SQL Editor. Safe to read top to bottom; it runs in one transaction.
--
-- Security model:
--   * RLS is enabled on every table.
--   * Browsers (anon / authenticated roles) may only SELECT `locations` and `game_days`.
--     Neither table holds personal data. Realtime streams `game_days` updates.
--   * All other reads/writes happen on the server through the `postgres` role
--     (DATABASE_URL, Drizzle) or the service-role key, both of which bypass RLS.

begin;

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.game_day_status   as enum ('scheduled', 'in_play', 'finished', 'canceled');
create type public.team_mode         as enum ('height', 'random');
create type public.rsvp_response     as enum ('yes', 'no');
create type public.entry_source      as enum ('rsvp', 'walk_in');
create type public.attendance_status as enum ('unknown', 'present', 'no_show');
create type public.court_state       as enum ('waiting', 'on_court');
create type public.game_status       as enum ('playing', 'done');
create type public.team_side         as enum ('A', 'B');
create type public.email_kind        as enum ('confirmed', 'someone_dropped', 'youre_in');
create type public.email_status      as enum ('queued', 'sent', 'failed');

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- locations
-- ---------------------------------------------------------------------------
create table public.locations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 100),
  address     text not null check (length(trim(address)) between 1 and 200),
  code        text not null unique check (code ~ '^[A-Z0-9]{2,10}$'),
  is_default  boolean not null default false,
  created_at  timestamptz not null default now()
);

-- At most one default location.
create unique index locations_single_default on public.locations (is_default) where is_default;

-- ---------------------------------------------------------------------------
-- admins (co-admins; owners also come from the ADMIN_EMAILS env var)
-- ---------------------------------------------------------------------------
create table public.admins (
  id          uuid primary key default gen_random_uuid(),
  email       extensions.citext not null unique,
  user_id     uuid unique references auth.users (id) on delete set null,
  is_owner    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- app_settings (single row)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  id                        smallint primary key default 1 check (id = 1),
  players_can_create_games  boolean  not null default false,
  roster_size               smallint not null default 10 check (roster_size between 4 and 20 and roster_size % 2 = 0),
  reduced_roster_min        smallint not null default 8  check (reduced_roster_min between 4 and 20 and reduced_roster_min % 2 = 0),
  updated_at                timestamptz not null default now(),
  check (reduced_roster_min <= roster_size)
);

create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- players
-- ---------------------------------------------------------------------------
create table public.players (
  id            uuid primary key default gen_random_uuid(),
  first_name    text not null check (length(trim(first_name)) between 1 and 50),
  last_name     text not null check (length(trim(last_name))  between 1 and 50),
  -- US numbers only, E.164: +1, area code 2-9xx, exchange 2-9xx, 4 digits.
  phone_e164    text not null unique check (phone_e164 ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$'),
  email         extensions.citext unique check (email is null or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  auth_user_id  uuid unique references auth.users (id) on delete set null,
  height_in     smallint check (height_in between 48 and 96),
  weight_lb     smallint check (weight_lb between 70 and 450),
  -- Private: never shown or sent to browsers.
  age           smallint check (age between 10 and 100),
  birth_month   smallint check (birth_month between 1 and 12),
  birth_year    smallint check (birth_year between 1900 and 2100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger players_updated_at before update on public.players
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- game_series (recurring batches created together)
-- ---------------------------------------------------------------------------
create table public.game_series (
  id                    uuid primary key default gen_random_uuid(),
  -- ISO weekdays: 1 = Monday … 7 = Sunday
  weekdays              smallint[] not null
                        check (cardinality(weekdays) between 1 and 7
                               and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  weeks                 smallint not null check (weeks between 1 and 52),
  created_by_admin_id   uuid references public.admins (id)  on delete set null,
  created_by_player_id  uuid references public.players (id) on delete set null,
  created_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- game_days
-- ---------------------------------------------------------------------------
create table public.game_days (
  id                       uuid primary key default gen_random_uuid(),
  -- YYYYMMDD-LOCCODE, or YYYYMMDD-LOCCODE-02 … for extra games at the same place and date.
  code                     text not null unique check (code ~ '^[0-9]{8}-[A-Z0-9]{2,10}(-[0-9]{2})?$'),
  location_id              uuid not null references public.locations (id) on delete restrict,
  series_id                uuid references public.game_series (id) on delete set null,
  local_date               date not null,                 -- Houston (America/Chicago) date
  seq                      smallint not null default 1 check (seq between 1 and 99),
  starts_at                timestamptz not null,
  rsvp_closes_at           timestamptz not null,          -- 11:59 PM Houston time, day before
  status                   public.game_day_status not null default 'scheduled',
  is_confirmed             boolean not null default false,
  confirmed_email_sent_at  timestamptz,
  team_mode                public.team_mode,
  version                  integer not null default 0,    -- bumped on every write; Realtime listens
  created_by_admin_id      uuid references public.admins (id)  on delete set null,
  created_by_player_id     uuid references public.players (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (location_id, local_date, seq),
  check (rsvp_closes_at < starts_at)
);

create index game_days_starts_at on public.game_days (starts_at);

create trigger game_days_updated_at before update on public.game_days
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- line_entries: one row per person per game day
--   * registered player:   player_id set, no names, no host
--   * +1 guest:            names set, host_entry_id set
--   * name-only walk-in:   names set, no host, source = 'walk_in'
-- ---------------------------------------------------------------------------
create table public.line_entries (
  id                 uuid primary key default gen_random_uuid(),
  game_day_id        uuid not null references public.game_days (id) on delete cascade,
  player_id          uuid references public.players (id) on delete cascade,
  first_name         text check (first_name is null or length(trim(first_name)) between 1 and 50),
  last_name          text check (last_name  is null or length(trim(last_name))  between 1 and 50),
  host_entry_id      uuid,
  source             public.entry_source not null default 'rsvp',
  added_by_admin_id  uuid references public.admins (id) on delete set null,

  -- RSVP line (tentative, before game day)
  response           public.rsvp_response not null,
  line_key           timestamptz,                         -- when they (last) said Yes
  responded_at       timestamptz not null default now(),

  -- Court queue (game day)
  arrived_at         timestamptz,                         -- tapped "I'm here" / marked present
  attendance         public.attendance_status not null default 'unknown',
  queue_key          timestamptz,                         -- arrival time; reset when a loser goes to the back
  queue_tiebreak     integer not null default 0,          -- random order among losers sent back together
  court_state        public.court_state not null default 'waiting',

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  unique (id, game_day_id),
  -- A guest's host must be on the same game day.
  foreign key (host_entry_id, game_day_id)
    references public.line_entries (id, game_day_id) on delete cascade,

  constraint line_entries_identity check (
       (player_id is not null and host_entry_id is null     and first_name is null     and last_name is null)
    or (player_id is null     and host_entry_id is not null and first_name is not null and last_name is not null)
    or (player_id is null     and host_entry_id is null     and first_name is not null and last_name is not null
        and source = 'walk_in')
  ),
  constraint line_entries_yes_has_line_key  check (response = 'no' or line_key is not null),
  constraint line_entries_present_in_queue  check (attendance <> 'present' or (arrived_at is not null and queue_key is not null)),
  constraint line_entries_on_court_present  check (court_state = 'waiting' or attendance = 'present')
);

-- One entry per registered player per game day.
create unique index line_entries_player_once on public.line_entries (game_day_id, player_id) where player_id is not null;
-- One guest per host.
create unique index line_entries_one_guest on public.line_entries (host_entry_id) where host_entry_id is not null;
-- RSVP line order.
create index line_entries_rsvp_line on public.line_entries (game_day_id, response, line_key);
-- Court queue order.
create index line_entries_court_queue on public.line_entries (game_day_id, attendance, court_state, queue_key, queue_tiebreak);

create trigger line_entries_updated_at before update on public.line_entries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- games: each run on the court
-- ---------------------------------------------------------------------------
create table public.games (
  id           uuid primary key default gen_random_uuid(),
  game_day_id  uuid not null references public.game_days (id) on delete cascade,
  number       smallint not null check (number >= 1),
  team_size    smallint not null check (team_size between 2 and 10),   -- 5, or 4 for 4 on 4
  status       public.game_status not null default 'playing',
  winner       public.team_side,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (game_day_id, number),
  check ((status = 'done') = (winner is not null and finished_at is not null))
);

-- Only one game in progress per game day.
create unique index games_one_playing on public.games (game_day_id) where status = 'playing';

-- ---------------------------------------------------------------------------
-- game_players: who was on which team in each game
-- ---------------------------------------------------------------------------
create table public.game_players (
  game_id        uuid not null references public.games (id) on delete cascade,
  line_entry_id  uuid not null references public.line_entries (id) on delete cascade,
  team           public.team_side not null,
  primary key (game_id, line_entry_id)
);

create index game_players_entry on public.game_players (line_entry_id);

-- ---------------------------------------------------------------------------
-- email_log: one row per email attempt; the unique key prevents double sends
-- ---------------------------------------------------------------------------
create table public.email_log (
  id           uuid primary key default gen_random_uuid(),
  game_day_id  uuid not null references public.game_days (id) on delete cascade,
  player_id    uuid not null references public.players (id) on delete cascade,
  kind         public.email_kind not null,
  dedupe_key   text not null default '',
  resend_id    text,
  status       public.email_status not null default 'queued',
  error        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (game_day_id, player_id, kind, dedupe_key)
);

create trigger email_log_updated_at before update on public.email_log
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.locations     enable row level security;
alter table public.admins        enable row level security;
alter table public.app_settings  enable row level security;
alter table public.players       enable row level security;
alter table public.game_series   enable row level security;
alter table public.game_days     enable row level security;
alter table public.line_entries  enable row level security;
alter table public.games         enable row level security;
alter table public.game_players  enable row level security;
alter table public.email_log     enable row level security;

-- Belt and braces: browsers can't write anything, and can only read the two public tables.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke select on
  public.admins, public.app_settings, public.players, public.game_series,
  public.line_entries, public.games, public.game_players, public.email_log
from anon, authenticated;

create policy "Anyone can read locations"
  on public.locations for select to anon, authenticated using (true);

create policy "Anyone can read game days"
  on public.game_days for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- Realtime: phones subscribe to game_days row updates, then refetch the line.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.game_days;

-- ---------------------------------------------------------------------------
-- Seed data
-- ---------------------------------------------------------------------------
insert into public.app_settings (id) values (1);

insert into public.locations (name, address, code, is_default)
values ('M.D. Anderson YMCA', '705 Cavalcade St, Houston, TX 77009', 'MDYMCA', true);

commit;
