# PickUp Game Day

RSVP and court-rotation app for a pickup basketball group. See `SPEC.md` (rules), `PLAN.md` (architecture), `CLAUDE.md` (conventions).

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values.
3. Run each file in `supabase/migrations/` in name order in the Supabase SQL Editor (currently seven).
4. `npm run dev` → http://localhost:3000

### Admin sign-in (email + password)

Admins sign in at `/login` with email and password (Supabase Auth). No emails are involved.

1. Put `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` (Supabase → Project Settings → API Keys).
2. Run `npm run admin:password` and pick a password (10+ characters, typing is hidden). It creates the admin's Supabase account (email already confirmed) or resets its password. Run it again any time to reset a forgotten password; `npm run admin:password -- someone@example.com` for a co-admin.
3. Sign in at `https://<your-app>/login`. Change the password later under Admin → Settings.

Only emails in `ADMIN_EMAILS` (or the `admins` table) are let in. Players creating game days (if that setting is on) can still use the "Email me a link instead" option, which needs Supabase's URL Configuration to list your app's URL.

### Email (Resend)

1. In Resend, verify the domain `hoops.digitalblvd.co` (Domains → add the DNS records it shows).
2. Create an API key (Sending access) and set `RESEND_API_KEY` in `.env.local` (and in Vercel). `EMAIL_FROM` is `PickUp Game Day <games@hoops.digitalblvd.co>`.
3. Restart the dev server, sign in, and open **Admin → Settings → Send a test email**. Pick an email type and tap **Send test email**. Use `delivered@resend.dev` to test without a real inbox, or your own address to see it arrive. **Preview** shows the email without sending.

If sending fails, the box shows Resend's exact error (for example an unverified domain).

### Without Supabase

```
npm run db:local    # terminal 1: in-memory Postgres with sample game days
npm run dev:local   # terminal 2
```

Then open a seeded game day, e.g. `/g/<tomorrow's date>-MDYMCA` (the db:local output prints the links).
Realtime isn't emulated locally, so the page refreshes on focus and every 20 seconds instead. `dev:local` also signs you in as the first `ADMIN_EMAILS` address (dev only), so `/admin` works without a magic link.

To try the page with sample data on real Supabase, paste `scripts/dev-seed.sql` into the SQL Editor (fake players; don't run it once real players have signed up).

## Scripts

- `npm run dev` / `npm run build` / `npm start`
- `npm run lint` · `npm run typecheck` · `npm test`

## License

GNU General Public License v3.0. See `LICENSE`.
