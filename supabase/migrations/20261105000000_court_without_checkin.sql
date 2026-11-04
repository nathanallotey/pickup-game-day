-- PickUp Game Day — let games run before "I'm here" check-in exists.
-- Run after 20261104000000_initial_schema.sql, in the Supabase SQL Editor.
--
-- The initial schema only allowed a player on court once marked present.
-- Until check-in is built, the court line is seeded from the RSVP line, so
-- anyone on the line can be put on court. Check-in will add its own rules.

begin;

alter table public.line_entries drop constraint line_entries_on_court_present;

commit;
