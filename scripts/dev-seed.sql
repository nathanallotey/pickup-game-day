-- DEV ONLY: fake players and game days for trying the app.
-- Safe to re-run. Do not run against production once real players sign up.
--
-- Creates game days 1, 2 and 3 days from today (Houston time) at 6:30 PM at MDYMCA:
--   day +1: 12 Yes (10 in, 2 waiting) · day +2: 7 Yes · day +3: empty
-- Fake phones use the 555-01xx range reserved for fiction.

insert into public.players (first_name, last_name, phone_e164, height_in, weight_lb, age)
values
  ('Marcus',  'Reed',     '+17135550101', 78, 215, 29),
  ('Andre',   'Coleman',  '+17135550102', 75, 190, 33),
  ('Devin',   'Price',    '+17135550103', 72, 175, 26),
  ('Jalen',   'Brooks',   '+17135550104', 74, 185, 24),
  ('Chris',   'Nguyen',   '+17135550105', 70, 165, 31),
  ('Tyler',   'Ward',     '+17135550106', 76, 205, 35),
  ('Isaiah',  'Hayes',    '+17135550107', null, null, null),
  ('Omar',    'Patel',    '+17135550108', 71, 170, 28),
  ('Kevin',   'Ortiz',    '+17135550109', 73, 200, 40),
  ('Brandon', 'Fields',   '+17135550110', 77, 220, 27),
  ('Luis',    'Herrera',  '+17135550111', 69, 160, 22),
  ('Sam',     'Whitaker', '+17135550112', null, 180, null),
  ('Darnell', 'Moss',     '+17135550113', 75, 195, 30),
  ('Eric',    'Lam',      '+17135550114', 68, 150, 25)
on conflict (phone_e164) do nothing;

with loc as (
  select id from public.locations where code = 'MDYMCA'
), days as (
  select ((now() at time zone 'America/Chicago')::date + n) as day
  from generate_series(1, 3) as n
)
insert into public.game_days (code, location_id, local_date, starts_at, rsvp_closes_at)
select
  to_char(days.day, 'YYYYMMDD') || '-MDYMCA',
  loc.id,
  days.day,
  (days.day + time '18:30') at time zone 'America/Chicago',
  (days.day + time '18:00') at time zone 'America/Chicago'  -- RSVPs close 30 minutes before tip-off
from days, loc
on conflict (code) do nothing;

-- Yes votes, a few minutes apart, in phone order.
with targets as (
  select gd.id as game_day_id, row_number() over (order by gd.local_date) as offset_day
  from public.game_days gd
  where gd.local_date between (now() at time zone 'America/Chicago')::date + 1
                          and (now() at time zone 'America/Chicago')::date + 2
), roster as (
  select p.id as player_id, row_number() over (order by p.phone_e164) as n
  from public.players p
  where p.phone_e164 like '+171355501%'
)
insert into public.line_entries (game_day_id, player_id, response, line_key, responded_at)
select t.game_day_id, r.player_id, 'yes', now() - interval '2 days' + r.n * interval '7 minutes',
       now() - interval '2 days' + r.n * interval '7 minutes'
from targets t
join roster r on r.n <= case t.offset_day when 1 then 12 else 7 end
on conflict do nothing;

update public.game_days gd
set is_confirmed = (select count(*) from public.line_entries le
                    where le.game_day_id = gd.id and le.response = 'yes') >= 10,
    version = gd.version + 1;
