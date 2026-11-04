# PickUp Game Day

RSVP and court-rotation app for a pickup basketball group. See `SPEC.md` (rules), `PLAN.md` (architecture), `CLAUDE.md` (conventions).

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values.
3. Run `supabase/migrations/*.sql` in order in the Supabase SQL Editor.
4. `npm run dev` → http://localhost:3000

## Scripts

- `npm run dev` / `npm run build` / `npm start`
- `npm run lint` · `npm run typecheck` · `npm test`
