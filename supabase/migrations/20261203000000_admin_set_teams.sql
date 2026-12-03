-- PickUp Game Day — admins can set the teams by hand.
-- Run after 20261108000000_email_payload.sql, in the Supabase SQL Editor.
--
-- Marks a game whose teams an admin set or changed. Undoing the result of a
-- hand-set game 1 puts it back on court with those teams, instead of going
-- back to the automatic matching.

begin;

alter table public.games add column teams_set_by_admin boolean not null default false;

commit;
