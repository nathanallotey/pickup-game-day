-- PickUp Game Day — email details.
-- Run after 20261107000000_four_on_four.sql, in the Supabase SQL Editor.
--
-- Each queued email keeps the details of what happened (who dropped, who moved
-- up, the count) so its text matches the moment it was queued. Short display
-- names only ("Andre C."), no contact details.

begin;

alter table public.email_log add column payload jsonb not null default '{}'::jsonb;

commit;
