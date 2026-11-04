-- PickUp Game Day — let admins run 4 on 4 when only 8 or 9 are here.
-- Run after 20261106000000_undo_result.sql, in the Supabase SQL Editor.
--
-- The game size for each game is decided from who's here: 5 on 5 with 10+,
-- 4 on 4 with 8 or 9 only if an admin turned this on for the game day.

begin;

alter table public.game_days add column allow_four_on_four boolean not null default false;

commit;
