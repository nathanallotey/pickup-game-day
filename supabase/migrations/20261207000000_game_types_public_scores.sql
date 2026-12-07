-- PickUp Game Day — game types (3/4/5 on 5), public game days, scores, and
-- RSVPs that close 30 minutes before tip-off.
-- Run after 20261203000000_admin_set_teams.sql, in the Supabase SQL Editor.

begin;

-- Players per side for this game day: 3 on 3 (needs 6), 4 on 4 (needs 8), 5 on 5 (needs 10).
alter table public.game_days
  add column team_size smallint not null default 5 check (team_size between 3 and 5);

-- Public game days are listed on /active-gamedays while RSVPs are open. Private ones are link-only.
alter table public.game_days
  add column is_public boolean not null default false;

create index game_days_public_open_idx
  on public.game_days (rsvp_closes_at)
  where is_public;

-- Running score for each game (null until someone keeps score).
alter table public.games
  add column score_a smallint check (score_a between 0 and 999),
  add column score_b smallint check (score_b between 0 and 999);

-- RSVPs now close 30 minutes before the start time (was 11:59 PM the night before).
-- Move the cutoff for every game day that hasn't started yet.
update public.game_days
   set rsvp_closes_at = starts_at - interval '30 minutes'
 where starts_at > now()
   and status = 'scheduled';

commit;
