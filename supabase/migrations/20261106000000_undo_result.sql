-- PickUp Game Day — undo a mistakenly tapped winner.
-- Run after 20261105000000_court_without_checkin.sql, in the Supabase SQL Editor.
--
-- When an admin records a result, the game it creates stores what the rotation
-- changed (each moved player's previous queue position), so Undo can put the
-- line back exactly. No personal data: only line entry ids and timestamps.

begin;

alter table public.games add column undo_snapshot jsonb;

commit;
