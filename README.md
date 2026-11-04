# PickUp Game Day

RSVP and court-rotation app for a pickup basketball group. See `SPEC.md` (rules), `PLAN.md` (architecture), `CLAUDE.md` (conventions).

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values.
3. Run each file in `supabase/migrations/` in name order in the Supabase SQL Editor (currently five).
4. `npm run dev` → http://localhost:3000

### Admin sign-in (Supabase Auth)

In the Supabase dashboard:

1. **Authentication → URL Configuration**: set Site URL to your app URL, and add redirect URLs `http://localhost:3000/**` and `https://<your-domain>/**`.
2. **Authentication → Emails → SMTP Settings**: turn on custom SMTP with Resend (host `smtp.resend.com`, port `465`, user `resend`, password = your Resend API key, sender on `hoops.digitalblvd.co`). Supabase's built-in mailer only sends a few emails per hour.
3. Optional, so links work even if opened in a different browser: **Authentication → Emails → Magic Link** template, change the link to
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/admin`

Only emails in `ADMIN_EMAILS` (or the `admins` table) get a link. Sign in at `/login`.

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
