# PickUp Game Day

RSVP and court-rotation app for a pickup basketball group. See `SPEC.md` (rules), `PLAN.md` (architecture), `CLAUDE.md` (conventions).

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values.
3. Run `supabase/migrations/*.sql` in order in the Supabase SQL Editor.
4. `npm run dev` → http://localhost:3000

### Without Supabase

```
npm run db:local    # terminal 1: in-memory Postgres with sample game days
npm run dev:local   # terminal 2
```

Then open a seeded game day, e.g. `/g/<tomorrow's date>-MDYMCA` (the db:local output prints the links).
Realtime isn't emulated locally, so the page refreshes on focus and every 20 seconds instead.

To try the page with sample data on real Supabase, paste `scripts/dev-seed.sql` into the SQL Editor (fake players; don't run it once real players have signed up).

## Scripts

- `npm run dev` / `npm run build` / `npm start`
- `npm run lint` · `npm run typecheck` · `npm test`
