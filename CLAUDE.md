@AGENTS.md

# PickUp Game Day

Web app for a pickup basketball group (~32 players). Players open a game day link from a group text, tap Yes/No, and watch a live line. On game day they tap "I'm here" at the gym; arrival order sets who plays. Admins create game days and run the court (attendance, tap the winner, see who's up next).

- **SPEC.md is the source of truth for product rules.** If this file and SPEC.md disagree, SPEC.md wins — then fix this file.
- **PLAN.md** has the schema, routes, and build phases.
- Items marked _(pending)_ are defaults awaiting the owner's confirmation. Don't build anything that hard-codes them in more than one place.

## Stack

- **Next.js 16** (App Router, TypeScript strict, `src/` dir, Turbopack, `cacheComponents` on), **Tailwind CSS v4**, React 19. Next 16 differs from older versions: read `node_modules/next/dist/docs/` before using an API you're unsure of. Middleware is now **`src/proxy.ts`** (export `proxy`, Node runtime).
- **Supabase**: Postgres, Realtime, Auth (admins: email + password via `signInWithPassword`; players creating game days: magic link). Clients: `src/lib/supabase/browser.ts`, `src/lib/supabase/server.ts`.
- **Drizzle ORM** + `postgres` driver over Supabase's transaction pooler (`DATABASE_URL`) for all server reads/writes (transactions needed).
- **Migrations are hand-written SQL** in `supabase/migrations/<timestamp>_<name>.sql`, applied in the Supabase SQL Editor. The Drizzle schema in `src/lib/db/schema.ts` must mirror them. Never edit an applied migration; add a new one.
- **Resend** for email, with plain HTML + text templates in `src/lib/email/templates.ts` (no React Email). Supabase Auth SMTP also goes through Resend.
- **Vercel** hosting. **Vitest** for tests. **zod** v4 for validation. **libphonenumber-js** for phones. **@date-fns/tz** for time zones.
- Package manager: **npm** (pnpm/corepack aren't installed on this machine).
- Env: `src/lib/env.ts` (`appEnv()`, `dbEnv()`, `supabaseEnv()`, `emailEnv()`, each validated on first use so one missing feature's keys don't break the others; server only) and `src/lib/public-env.ts` (NEXT_PUBLIC_* only). Every new key goes in `.env.example` too. `ADMIN_EMAILS` holds owners; co-admins live in the `admins` table.

## Product rules (summary of SPEC.md)

**Game days**
- Created by admins (owner + a few co-admins) with date, start time, location, **game type** (`game_days.team_size`: 3 on 3 needs 6, 4 on 4 needs 8, 5 on 5 needs 10; default 5) and **public/private** (`game_days.is_public`, default private). Admins can change game type and visibility later (`src/lib/services/game-day-settings.ts`; a new game type re-splits the line and may confirm/unconfirm). Admins and the game day's creator can delete a game day (`src/lib/services/delete-game-day.ts`: one locked delete, everything cascades, no emails; open phones see "deleted" on the next refetch or a Realtime DELETE). Public game days are listed on `/active-gamedays` while RSVPs are open. Default location: M.D. Anderson YMCA, 705 Cavalcade St, Houston, TX 77009 (code `MDYMCA`).
- Code: `YYYYMMDD-LOCATIONCODE` using the Houston local date, e.g. `20261104-MDYMCA`. Admins type location codes. Same date + location again → `-02`, `-03` (first keeps its plain code, `-01` redirects to it) _(pending)_.
- Recurring: any weekdays Mon–Sun + number of weeks; all game days are created up front.
- Setting "players can create game days" exists, **off** at launch. Players must log in by magic link with their registered email to create one.
- **All times are America/Chicago.** Store `timestamptz`; convert only through `src/lib/time.ts`.

**Signing up**
- First name, last name, US phone (required); email, height, weight, age (optional). With age, optional birth month + year.
- Returning players recognized by phone or email; device remembered via signed cookie so they just tap Yes/No.
- One +1 per player (guest first + last name required). The guest goes to the **end of the line at the moment they're added** (directly after the host if added at sign-up). Guest counts toward 10 and drops if the host drops _(pending)_.
- RSVP Yes closes **30 minutes before the start time** (same-day RSVPs allowed). After cutoff, Yes is blocked; No still works and still moves the line up.
- No player cap. No identity verification for RSVPs _(accepted risk)_.

**RSVP line (before game day — tentative)**
- Yes voters ranked by when they said Yes. First come, first priority.
- Numbers below are for 5 on 5; everything scales with the game type (roster = 2 × team_size).
- Live count everywhere, no refresh: "7 of 10. Need 3 more to confirm."
- 10th Yes → game day **Confirmed**, tentative teams shown. Players 11+ are **Waiting**, in order.
- Yes → No anytime. If they were in the first 10, next waiting person moves up automatically.
- A drop that leaves fewer than 10 → back to **Not confirmed**. Confirmed email only the first time _(pending)_.

**Game day: arrival and attendance**
- Players tap **"I'm here"** at the gym; the timestamp sets the **playing order** (court queue). The RSVP line does not decide who plays. Host checks in their guest. Button shows from 2 h before start; no location check _(pending)_.
- Admins confirm present / no-show for everyone who said Yes.
- Admins and the game day's creator can add players by hand (registered or name-only) at any time, even after cutoff. They join the end of the RSVP line; check-in stays pending unless "They're here now" is ticked.

**Teams**
- The game day's type (3/4/5 a side), needs 2 × that present. With enough for one size smaller (8–9 for 5 on 5, 6–7 for 4 on 4), admins may run the smaller game. No smaller game for 3 on 3.
- Game 1: first 10 (or 8) arrivals. If ≥7 of them have height → sort tallest→shortest, snake draft (A, B, B, A, A, B…), missing heights = group average. Otherwise random.
- Height and weight shown on rosters to everyone. **Age, birth month/year are stored but never shown or sent to the browser.**
- During a game an admin (or the game day's creator) keeps score with +1/+2/+3/−1 (`games.score_a`/`score_b`); every phone shows it, and history shows final scores.
- After each game, an admin (or the creator) taps the winner. Winners stay on, no win limit.
- Next 5 (or 4) in the court queue play the winners. If not enough are waiting, they all go in and the remaining spots are filled at random from the losers.
- Losers not pulled back in go to the end of the court queue **in random order**.
- App shows who is up next; final sorting happens on the court.

**Email** (only players with an email)
- Game confirmed → everyone in, when the 10th says Yes (once per game day).
- Someone in the first 10 drops → "someone dropped" to confirmed players + "you're in" to whoever moved up.
- SMS comes later. Don't build it yet.

**Auth**: Admins sign in with email + password (account set with `npm run admin:password`); email must be in `ADMIN_EMAILS` or `admins`. Players: magic link, only to create game days (setting on), email must match a registered player. RSVPs and "I'm here" never require login.

## Architecture rules

- **All spec rules live in `src/lib/line/`** as pure functions. No DB, no `Date.now()`, no `Math.random()` inside — pass `now` and an `rng` in. Every spec bullet gets a test.
- **Only `src/lib/services/` writes game state.** Every write runs in one transaction that first does `SELECT … FOR UPDATE` on the `game_days` row, then calls `lib/line`, persists, and increments `game_days.version`.
- Emails: `saveLine` (every line change) runs `planLineEmails` (`src/lib/email/plan.ts`, pure) and queues rows in `email_log` **inside the same locked transaction**; the unique (game_day, player, kind, dedupe_key) key and `game_days.confirmed_email_sent_at` make each email queue at most once. Actions call `sendAfter(result)`, which sends the queued ids in `after()` with Resend idempotency keys. Without RESEND_API_KEY rows stay `queued`. Only players with an email; +1 guests never.
- Order is **derived**, never stored as numeric positions. RSVP line: always rank in TS with `rankLine()` (`line_key`, then players before guests on ties, then `id`; guests whose host isn't on the line are dropped). Court queue: present + waiting, `(queue_key, queue_tiebreak, id)`; `queue_key` starts as `arrived_at`, and losers get a fresh `queue_key` with a random tiebreak.
- Realtime: clients subscribe to UPDATEs on their `game_days` row only, then refetch `/api/g/[code]/state`. Also refetch on `visibilitychange`/focus (phones drop sockets).
- **Never send phone numbers, emails, age, or birth month/year to the browser** except a player's own data on `/me`. Public payloads are built by one sanitizer function.
- RLS enabled on every table. `anon` may SELECT only `game_days` and `locations`. The service-role key and DB URL are server-only.
- Server Actions: validate with zod, identify the caller (device cookie or admin session), call a service. No business logic in components or actions. Actions return `ActionResult` with the fresh `GameDayState` so the tapping phone updates instantly.
- Browser-bound game day data is built only by `buildGameDayState()` in `src/lib/game-day/public-state.ts` from the narrow `RosterRow` select in `load-state.ts`. Never widen that select with private columns.
- Device identity: `src/lib/identity.ts` (httpOnly HMAC-signed `pgd_player` cookie, 400 days). Returning lookup by phone/email in `src/lib/services/players.ts`.
- Next 16 + `cacheComponents`: anything reading cookies/DB in a page goes inside `<Suspense>`. A server component that reads the DB without touching cookies must `await connection()` first, or it gets frozen at build time.
- Admin auth: `src/lib/auth.ts` is the only place that decides access (`requireAdmin`, `getAdminSession`, `getCreator`, `mayRequestMagicLink`). Every admin page AND every admin Server Action calls it; `src/proxy.ts` only refreshes the Supabase session and does an optimistic redirect. Admin accounts are created / reset with `npm run admin:password` (`scripts/set-admin-password.mjs`, service-role key, no email). Player magic links land on `/auth/callback` (PKCE code) or `/auth/confirm` (token_hash template); stray landings are forwarded by `src/lib/auth-redirect.ts`. `DEV_ADMIN_EMAIL` is a local-dev-only stand-in, ignored outside `next dev`.
- Game day creation rules (dates, codes, start times) are pure in `src/lib/schedule/plan.ts`; `src/lib/services/schedule.ts` writes them in one transaction, locking the location row while numbering -02/-03 codes.
- Court (game day): pure rules in `src/lib/line/court.ts` build on Phase 3 `makeFirstTeams` / `rotate`. Game 1's tentative teams use a seeded draw (`tentativeTeams`) so every phone and the admin's first Who Won? tap agree. `src/lib/services/court.ts` `recordWinner` saves game 1 from those teams on the first tap, rotates, and guards double taps with `gameNumber`. Each tap stores an `undo_snapshot` on the game it creates; `undoLastResult` undoes only the most recent result (undoing game 1 returns to the tentative teams). The court line is **people who are here, in arrival order**: check-in sets `attendance = present`, `arrived_at` and `queue_key` to the arrival time; game 1 is the first 10 arrivals (`src/lib/line/arrival.ts` `gameOneFromArrivals`). Before check-in opens (and nobody's here) the page only shows an RSVP preview, and Who Won? is disabled.
- Admin-set teams: admins can replace the teams of the game on court (or set game 1 by hand before the first Who Won? tap) with `setTeams` in `src/lib/services/court.ts`; rules in `src/lib/line/team-edit.ts` (`validateTeams`: only people who are here, no duplicates, 1 to rosterSize/2 per side, uneven allowed; `teamChanges`). Anyone taken off the court goes to the front of the line. The game gets `games.teams_set_by_admin = true`, and undoing game 1's result keeps admin-set teams instead of going back to the tentative draw.
- Game size: `src/lib/line/game-size.ts` `sizeRulesFor(teamSize)` turns the game type into `{ rosterSize, reducedRosterMin }` (services: `sizeRules(gameDay)` / `rosterSize(gameDay)` in `services/game-day.ts`; `app_settings.roster_size` is no longer used). `nextTeamSize(hereCount, allowFourOnFour, rules)` decides each game from who's here: full size with a full roster, one smaller only after an admin taps "Run N on N" (`game_days.allow_four_on_four`, kept as the column name for "allow one size smaller"). Growing 4→5: winners add one from the front of the line; shrinking 5→4: a random winner sits out at the front of the line (`planNextGame` `winnersBenched`).
- Check-in services: `src/lib/services/arrival.ts` (`checkIn` for players inside the window, `setAttendance` and `addPlayer` for admins and the creator any time, even after the RSVP cutoff; `addPlayer` goes through `saveLine` so emails queue, rows get `source = walk_in`, and it only marks present with `checkIn`). A no-show leaves the court line; marking them here again puts them at the back.
- Admin line fixes are pure in `src/lib/line/admin.ts` (remove; put back in original spot). Saying No keeps `line_key` so a mistaken No can be restored.
- No magic numbers: game types (`TEAM_SIZES`), default (`DEFAULT_TEAM_SIZE`), RSVP cutoff (`RSVP_CLOSES_MINUTES_BEFORE`), max score and the height threshold live in `lib/line/constants.ts`; roster sizes derive from the game day's `team_size`.
- Score: pure rules in `src/lib/line/score.ts`; `setScore` in `services/court.ts`. Scoring game 1 before the first Who Won? tap saves game 1 on court from the tentative teams; undoing game 1 then keeps it on court (only a game 1 created by the tap itself, with no score and no admin-set teams, goes back to the tentative teams).
- Court access: `getGameDayManager(code)` / `requireGameDayManager` in `src/lib/auth.ts` allow admins or the player who created the game day (by registered email). Creators get the court controls on `/admin/g/[code]` (Who Won?, score, teams, undo, smaller game), attendance, Add a player (names-only picker of registered players) and Delete game day, but not line fixes (remove / put back) or game day settings; those Server Actions check `getGameDayManager`, the rest still `getAdminSession`. Creators may request a magic link even after "players can create" is turned off.
- Public list: `src/lib/game-day/active-list.ts` selects only counts and game day fields, never names.

## Mobile-first UI conventions

- Design at 375px wide first; desktop is a centered column (`max-w-md mx-auto`). Nothing depends on hover.
- Tap targets ≥ 48px. Primary action (Yes/No) is a sticky bottom bar with safe-area padding (`pb-[env(safe-area-inset-bottom)]`).
- One page per job: the game day page does sign-up, RSVP, line, and teams. Use bottom sheets, not new pages, for forms.
- Forms: correct `inputMode`/`autocomplete` (`tel`, `email`, `given-name`, `family-name`), height as ft + in selects.
- Optimistic UI on Yes/No, reconciled with server state. Show a clear "Live" / "Reconnecting…" indicator.
- Dynamic OG image per game day so group-text previews show date and count.
- Text sizes ≥ 16px on inputs (prevents iOS zoom). Respect dark mode via Tailwind `dark:`.
- Plain, short copy ("You're #8 in line", "You're in", "Waiting — 2 ahead of you").

## Code conventions

- TypeScript strict; no `any`. Prefer `type` over `interface`. Named exports.
- Files kebab-case; React components PascalCase. Server Components by default; `"use client"` only where needed (live list, forms).
- Folder layout: `src/app` (routes), `src/components`, `src/lib/line` (rules), `src/lib/services` (transactions), `src/lib/db` (Drizzle schema/client), `src/lib/email`, `src/lib/time.ts`, `src/lib/identity.ts`.
- DB naming: snake_case tables/columns; enums as Postgres enums. Every schema change = a new migration file; never edit an applied migration. New tables must enable RLS and revoke browser access unless they're intentionally public.
- Dates: use `@date-fns/tz` with `"America/Chicago"`; never `new Date().toLocaleString()` without the zone.
- Env vars validated at boot in `src/lib/env.ts`. Never commit `.env*` (except `.env.example`).
- Tests next to code (`*.test.ts`). Service tests run the real transactions against in-memory Postgres with the real migrations via `src/test/test-database.ts` (start it in `beforeAll`, then dynamically import the service). Run `npm test`, `npm run typecheck`, and `npm run lint` before calling work done.

## Commands

```
npm run dev        # local dev against .env.local (real Supabase), http://localhost:3000
npm run db:local   # in-memory Postgres (PGlite) on :54329 with migrations + scripts/dev-seed.sql
npm run dev:local  # the app pointed at db:local (no Realtime/Auth; page falls back to polling)
npm run build
npm test           # vitest run
npm run typecheck  # tsc --noEmit
npm run lint
```
