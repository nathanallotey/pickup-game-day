# PickUp Game Day — Build Plan

Status: **proposal, not started.** Rules follow SPEC.md (including its Decisions table). Remaining open questions are in section 7.

Two lines, two phases:
- **RSVP line** (before game day): ordered by when people said Yes. Drives the count, Confirmed/Not confirmed, and emails. Tentative.
- **Court queue** (game day): ordered by when people tapped "I'm here". Drives who actually plays, teams, and rotation.

---

## 1. Architecture at a glance

```
Phone (group-text link)
   │  GET /g/20261104-MDYMCA
   ▼
Next.js App Router on Vercel
   ├─ Server Components  → read sanitized game state
   ├─ Server Actions      → every write (RSVP, +1, admin actions)
   │     └─ lib/services/*  opens ONE Postgres transaction,
   │          locks the game_day row (SELECT … FOR UPDATE),
   │          calls pure rules in lib/line/*, writes, bumps game_days.version
   │     └─ after(): send Resend emails from returned events
   └─ GET /api/g/[code]/state → sanitized JSON for live refresh
                 ▲
Supabase         │ refetch on ping
   ├─ Postgres (hand-written SQL migrations in supabase/migrations, mirrored by a Drizzle schema)
   ├─ Realtime: clients subscribe to UPDATEs on game_days(id) → "something changed"
   └─ Auth: magic links for admins, and for players creating game days (SMTP routed through Resend)
```

Key choices and why:

| Decision | Choice | Why |
| --- | --- | --- |
| DB access for writes | **Drizzle ORM over Supabase's pooled Postgres connection** (not supabase-js) | supabase-js can't run multi-statement transactions. The 10th-Yes race and the winner-tap rotation must be atomic. |
| Line order | **Derived, not stored as positions.** RSVP line ordered by `line_key`; court queue ordered by `queue_key` (set from the arrival time) | Dropping out needs no renumbering; "next person moves up" happens automatically. Losers go to the back by getting a new `queue_key`. |
| Line/queue rules | **Pure TypeScript in `src/lib/line/`**, no I/O, fully unit-tested | One place for every spec rule; easy to test the edge cases (cutoff, +1s, rotation). |
| Realtime | Clients listen to `game_days` row updates (only non-sensitive columns), then refetch `/api/g/[code]/state` | Never streams phone numbers/emails to browsers. RLS lets `anon` read only `game_days` + `locations`. |
| Cutoff enforcement | Checked at write time against `game_days.rsvp_closes_at` | No cron job needed. |
| Player identity | Signed, httpOnly, 1-year cookie holding `player_id` (+ phone/email lookup fallback) | Players don't log in to RSVP; they tap Yes/No on return. Magic-link login is only needed to create game days. |
| Emails | Resend + React Email templates, sent in `after()` post-commit, deduped via `email_log` unique key | Taps feel instant; retries can't double-send. |
| Time | All `timestamptz` in UTC; every display/derivation uses `America/Chicago` via one helper module | DST-safe; codes and cutoffs use Houston local date. |

---

## 2. Database (Postgres via Supabase)

All tables: `id uuid pk default gen_random_uuid()`, `created_at timestamptz default now()` unless noted. RLS **enabled on every table**; only `game_days` and `locations` have an `anon` SELECT policy (and only safe columns are meaningful there). All other access goes through the server.

### `locations`
| column | type | notes |
| --- | --- | --- |
| name | text | "M.D. Anderson YMCA" |
| address | text | "705 Cavalcade St, Houston, TX 77009" |
| code | text unique | `MDYMCA`; uppercase A–Z0–9, ≤ 10 chars |
| is_default | boolean | exactly one true (partial unique index) |

### `admins`
| column | type | notes |
| --- | --- | --- |
| email | citext unique | admin allowlist |
| user_id | uuid null → auth.users | filled on first login |
| is_owner | boolean | Nathan; can add/remove co-admins |

### `app_settings` (single row, `id = 1`)
| column | type | notes |
| --- | --- | --- |
| players_can_create_games | boolean default false | off at launch |
| roster_size | smallint default 10 | 5 on 5; kept as a setting, not a magic number |
| reduced_roster_min | smallint default 8 | 8 or 9 present → admins may run 4 on 4 |

### `players`
| column | type | notes |
| --- | --- | --- |
| first_name, last_name | text | required |
| phone_e164 | text unique | required, US only, normalized with libphonenumber-js (`+1…`) |
| email | citext unique null | optional; required to log in and create game days |
| auth_user_id | uuid null → auth.users | linked the first time the player logs in by magic link |
| height_in | smallint null | stored in inches, entered as ft/in |
| weight_lb | smallint null | |
| age | smallint null | **never** returned by public queries (nor the two below) |
| birth_month | smallint null | 1–12, optional |
| birth_year | smallint null | optional |
| updated_at | timestamptz | |

### `game_series` (recurring batches)
| column | type | notes |
| --- | --- | --- |
| weekdays | smallint[] | ISO weekday numbers |
| weeks | smallint | |
| created_by_admin_id | uuid null | |

### `game_days`
| column | type | notes |
| --- | --- | --- |
| code | text unique | `YYYYMMDD-LOCCODE`, or `YYYYMMDD-LOCCODE-02` etc. when that date + location already has a game day (see open question A) |
| local_date | date | Houston local date; with location_id + seq drives the code |
| seq | smallint | 1, 2, … per (local_date, location_id) |
| location_id | uuid → locations | |
| series_id | uuid null → game_series | |
| starts_at | timestamptz | |
| rsvp_closes_at | timestamptz | 30 minutes before starts_at, computed at insert (was 11:59 PM the night before until migration 7) |
| team_size | smallint 3–5, default 5 | game type: 3 on 3 (needs 6), 4 on 4 (needs 8), 5 on 5 (needs 10); admins can change it |
| is_public | boolean, default false | public game days are listed on `/active-gamedays` while RSVPs are open |
| status | enum `scheduled \| in_play \| finished \| canceled` | |
| is_confirmed | boolean | true while the RSVP line has ≥ 2 × team_size; flips back to false if a drop (or a bigger game type) leaves fewer |
| confirmed_email_sent_at | timestamptz null | the "confirmed" email goes out only the first time it becomes Confirmed (see open question B) |
| team_mode | enum `height \| random` null | decided when game 1 teams are built |
| version | integer default 0 | bumped on every write; Realtime listens to this row |
| created_by_admin_id / created_by_player_id | uuid null | one of them set |

### `line_entries` (one per person per game day; guests are entries too)
| column | type | notes |
| --- | --- | --- |
| game_day_id | uuid → game_days | |
| player_id | uuid null → players | null for a +1 guest |
| first_name, last_name | text null | only for people without a player record: +1 guests and name-only walk-ins |
| host_entry_id | uuid null → line_entries | the entry that brought this guest |
| source | enum `rsvp \| walk_in` | `walk_in` = added by hand by an admin or the creator (any time, even after cutoff) |
| added_by_admin_id | uuid null | the admin who added them (null if the creator did) |
| response | enum `yes \| no` | walk-ins are `yes` |
| line_key | timestamptz null | when they (last) said Yes; a guest's is the moment the guest was added |
| arrived_at | timestamptz null | set when they tap "I'm here" (or an admin marks them present) |
| attendance | enum `unknown \| present \| no_show` default `unknown` | tapping "I'm here" sets `present`; admins confirm or override |
| queue_key | timestamptz null | court-queue order; = `arrived_at` on arrival, reset to now() when a loser goes to the back |
| queue_tiebreak | integer | random order for losers sent back together |
| court_state | enum `waiting \| on_court` default `waiting` | |
| responded_at | timestamptz | |

Indexes: unique `(game_day_id, player_id)` where player_id not null; unique `(host_entry_id)` where not null (one guest per player); `(game_day_id, response, line_key)`; `(game_day_id, attendance, court_state, queue_key, queue_tiebreak)`.

- **RSVP line** = `response = 'yes'` ordered by `(line_key, id)`. First 10 are "In", the rest "Waiting".
- **Court queue** = `attendance = 'present' AND court_state = 'waiting'` ordered by `(queue_key, queue_tiebreak, id)`.

### `games` (each run on the court)
| column | type | notes |
| --- | --- | --- |
| game_day_id | uuid | |
| number | smallint | 1, 2, 3… unique per game day |
| status | enum `playing \| done` | created when an admin taps "Start game" |
| team_size | smallint | the game type, or one smaller when an admin runs a smaller game |
| winner | enum `A \| B` null | |
| score_a, score_b | smallint null 0–999 | running score kept by an admin or the game day's creator |
| started_at, finished_at | timestamptz null | |

### `game_players`
| column | type | notes |
| --- | --- | --- |
| game_id | uuid → games | |
| line_entry_id | uuid → line_entries | |
| team | enum `A \| B` | winners keep their letter |
| pk | `(game_id, line_entry_id)` | |

### `email_log`
| column | type | notes |
| --- | --- | --- |
| game_day_id, player_id | uuid | |
| kind | enum `confirmed \| someone_dropped \| youre_in` | |
| dedupe_key | text | e.g. the drop's line_entry id + version |
| resend_id | text null | |
| status | enum `queued \| sent \| failed` | |
| unique | `(game_day_id, player_id, kind, dedupe_key)` | |

---

## 3. Where the line/queue logic lives

```
src/lib/line/            ← PURE. No DB, no Date.now(), no Math.random() — all injected.
  types.ts               LineEntry, GameDayState, Event types
  order.ts               sortRsvpLine(), splitInWaiting(entries, rosterSize), sortCourtQueue()
  rsvp.ts                applyYes / applyNo / addGuest / removeGuest → { nextState, events[] }
                         events: became_confirmed, became_unconfirmed, dropped_from_in, moved_up(entryId)
  cutoff.ts              rsvpClosesAt(startsAt), canSayYes(now, gameDay)
  arrival.ts             canCheckIn(now, gameDay), checkIn(entry, now), markNoShow
  teams.ts               shouldBalanceByHeight(players) (≥7 of 10 with height),
                         fillMissingHeights(players) (group average),
                         snakeDraft(sortedByHeight), randomTeams(rng)
  game-size.ts           allowedTeamSizes(presentCount) → [5] | [4] | [5, 4] | []
  rotation.ts            nextGame({ winners, losers, queue, teamSize, rng })
                         → { nextTeams, losersToBack[] in random order }
  code.ts                gameDayCode(localDate, locationCode, seq)
  *.test.ts              Vitest, table-driven, one test per spec bullet

src/lib/services/        ← the ONLY code that writes game state
  game-day.ts            withGameDayLock(id, fn): BEGIN; SELECT … FOR UPDATE; load; fn; persist; version++; COMMIT
  rsvp.ts                sayYes, sayNo, addGuest… → returns events for emailing
  arrival.ts             checkIn (player, or host for their guest), setAttendance, addPlayer
  court.ts               startGame(teamSize), recordWinner, setTeams (admin picks teams)

src/app/**/actions.ts    ← thin Server Actions: validate (zod) → identify caller → call service → after(sendEmails)
```

Rule of thumb: if it's in SPEC.md as a rule, it lives in `lib/line/`. Services only load, lock, persist, and translate events into emails.

---

## 4. Pages and routes

Mobile-first; everything a player needs is on **one page**: the game day link.

| Route | Who | What |
| --- | --- | --- |
| `/` | anyone | Upcoming game days as big cards; your status on each if the device knows you |
| `/g/[code]` | anyone | **The group-text link.** Before game day: date/time, location (tap → Maps), live "7 of 10. Need 3 more to confirm.", sticky Yes/No bar, your spot in line, In list (name, height, weight), Waiting list, tentative teams once confirmed. On game day: sticky **"I'm here"** button (also checks in your +1), arrival order, current game, "Up next". Unknown device → inline sign-up sheet |
| `/g/[code]/opengraph-image` | link previews | Dynamic OG image ("Wed Nov 4 · 7 of 10 in") so the group-text preview is useful |
| `/me` | player | Edit name/phone/email/height/weight/age; "Not you? Switch player" |
| `/api/g/[code]/state` | anyone | GET sanitized JSON used by the live-refresh client |
| `/login` | admins, players | Enter email → magic link |
| `/auth/callback` | — | Supabase code exchange. Allows emails in `admins`; allows registered players' emails only when `players_can_create_games` is on (and links `auth_user_id`) |
| `/new` | admins (or logged-in players when setting on) | Date, start time, location (default MDYMCA), recurring: any weekdays Mon–Sun + number of weeks, preview of codes before creating |
| `/admin` | admins | Game day list |
| `/active-gamedays` | anyone | Public game days still taking RSVPs: date, time, game type, location, "7 of 10". No player data |
| `/admin/g/[code]` | admins, and the player who created it (court controls only) | Game type / public-private (admins), score keeping, Court mode: attendance checklist (present / no-show for every Yes), add walk-in, start game (5 on 5, or 4 on 4 when 8–9 present), **tap winning team**, up next, cancel day |
| `/admin/settings` | owner/admins | Co-admins, locations, "Players can create game days" toggle |

`src/proxy.ts` (Next 16's name for middleware) refreshes the Supabase session and guards `/admin/*` and `/new`.

---

## 5. Build phases

1. **Scaffold** ✅: Next.js 16 (TS, Tailwind v4, App Router, `src/`), Supabase clients, env validation, first SQL migration with RLS, git. Still to do in Phase 2: Drizzle schema mirroring the migration, Vercel project.
2. **Rules engine**: `lib/line/*` with full tests (no UI yet).
3. **Player flow** ✅: `/g/[code]`, sign-up, device cookie, returning lookup, I'm In / I'm Out, +1, live count via Realtime (+ focus/poll fallback). Emails from line events still to do in phase 6.
4. **Login + create** ✅: magic link (admins, and players when the setting is on), create (single + recurring) with -02 codes, copy share link, remove / put back players, settings toggle. Co-admin management UI still to do.
5. **Game day**: ✅ game 1 teams (height snake / random) on the player page, admin Who Won?, winner-stays rotation, Up Next, games-today history. ✅ "I'm here" check-in (arrival order sets the court line), attendance checklist, walk-ins. ✅ 4 on 4 when 8–9 are here (admin opt-in; sizes switch automatically as people arrive or leave). Still to do: finishing / canceling a game day. (Undo of the most recent result ✅.)
6. **Email** ✅: Game Confirmed, Spot Opened, You're In via Resend from games@hoops.digitalblvd.co; queued once per event in the line transaction; admin Settings has Send a test email + Preview. Still to do: a retry for emails left `queued`/`failed` (e.g. a Vercel cron).
7. **Polish**: OG images, empty/error states, accessibility pass on a real phone, seed data, deploy.
8. (Later) SMS.

---

## 6. Accounts & setup you'll need

- Supabase project (free tier is fine for ~32 players). Grab: URL, anon key, service role key, pooled connection string (transaction mode).
- Resend: `hoops.digitalblvd.co` is set up. Need the API key.
- Vercel project linked to the repo; env vars copied in.
- Admin email list (yours + co-admins).

---

## 7. Still open (defaults in use until answered)

A. **Same-day codes.** The first game day gets `20261103-MDYMCA` when created. If a second one is added later, renaming the first would break links already texted out. Default: the first keeps its plain code (and `-01` redirects to it); later ones get `-02`, `-03`.
B. **Re-confirming.** If it drops to 9 and then gets back to 10, does everyone get the "confirmed" email again? Default: no, only the first time.
C. **"I'm here" window and checks.** Default: the button shows from 2 hours before start until the game day ends. No location check (trusted, like RSVPs); admins catch fakes with the attendance checklist.
D. **Guests.** Default: a +1 counts toward the 10, and drops out if their host drops. The host taps "I'm here" for their guest.
E. **Who plays when the RSVP-confirmed 10 arrive after others.** Default: arrival order only. A walk-in or someone from Waiting who arrives first plays first.
