/**
 * Drizzle mirror of supabase/migrations. The SQL files are the source of truth;
 * keep this file in sync by hand whenever a migration changes the schema.
 * (Foreign keys to auth.users live only in SQL.)
 */
import {
  boolean,
  customType,
  date,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const citext = customType<{ data: string }>({ dataType: () => "extensions.citext" });
const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => tstz("created_at").notNull().defaultNow();

export const gameDayStatus = pgEnum("game_day_status", ["scheduled", "in_play", "finished", "canceled"]);
export const teamMode = pgEnum("team_mode", ["height", "random"]);
export const rsvpResponse = pgEnum("rsvp_response", ["yes", "no"]);
export const entrySource = pgEnum("entry_source", ["rsvp", "walk_in"]);
export const attendanceStatus = pgEnum("attendance_status", ["unknown", "present", "no_show"]);
export const courtState = pgEnum("court_state", ["waiting", "on_court"]);
export const gameStatus = pgEnum("game_status", ["playing", "done"]);
export const teamSide = pgEnum("team_side", ["A", "B"]);
export const emailKind = pgEnum("email_kind", ["confirmed", "someone_dropped", "youre_in"]);
export const emailStatus = pgEnum("email_status", ["queued", "sent", "failed"]);

export const locations = pgTable("locations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  code: text("code").notNull().unique(),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: createdAt(),
});

export const admins = pgTable("admins", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: citext("email").notNull().unique(),
  userId: uuid("user_id").unique(),
  isOwner: boolean("is_owner").notNull().default(false),
  createdAt: createdAt(),
});

export const appSettings = pgTable("app_settings", {
  id: smallint("id").primaryKey().default(1),
  playersCanCreateGames: boolean("players_can_create_games").notNull().default(false),
  rosterSize: smallint("roster_size").notNull().default(10),
  reducedRosterMin: smallint("reduced_roster_min").notNull().default(8),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

export const players = pgTable("players", {
  id: uuid("id").primaryKey().defaultRandom(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  phoneE164: text("phone_e164").notNull().unique(),
  email: citext("email").unique(),
  authUserId: uuid("auth_user_id").unique(),
  heightIn: smallint("height_in"),
  weightLb: smallint("weight_lb"),
  age: smallint("age"),
  birthMonth: smallint("birth_month"),
  birthYear: smallint("birth_year"),
  createdAt: createdAt(),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

export const gameSeries = pgTable("game_series", {
  id: uuid("id").primaryKey().defaultRandom(),
  weekdays: smallint("weekdays").array().notNull(),
  weeks: smallint("weeks").notNull(),
  createdByAdminId: uuid("created_by_admin_id").references(() => admins.id, { onDelete: "set null" }),
  createdByPlayerId: uuid("created_by_player_id").references(() => players.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const gameDays = pgTable("game_days", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  locationId: uuid("location_id")
    .notNull()
    .references(() => locations.id, { onDelete: "restrict" }),
  seriesId: uuid("series_id").references(() => gameSeries.id, { onDelete: "set null" }),
  localDate: date("local_date", { mode: "string" }).notNull(),
  seq: smallint("seq").notNull().default(1),
  startsAt: tstz("starts_at").notNull(),
  rsvpClosesAt: tstz("rsvp_closes_at").notNull(),
  status: gameDayStatus("status").notNull().default("scheduled"),
  isConfirmed: boolean("is_confirmed").notNull().default(false),
  confirmedEmailSentAt: tstz("confirmed_email_sent_at"),
  teamMode: teamMode("team_mode"),
  /** Players per side: 3, 4 or 5 (needs 6, 8 or 10 to confirm). */
  teamSize: smallint("team_size").notNull().default(5),
  /** Listed on /active-gamedays while RSVPs are open. Private game days are link-only. */
  isPublic: boolean("is_public").notNull().default(false),
  /** Admin chose to run one size smaller (e.g. 4 on 4 in a 5-on-5 game day) when not enough are here. */
  allowFourOnFour: boolean("allow_four_on_four").notNull().default(false),
  version: integer("version").notNull().default(0),
  createdByAdminId: uuid("created_by_admin_id").references(() => admins.id, { onDelete: "set null" }),
  createdByPlayerId: uuid("created_by_player_id").references(() => players.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

export const lineEntries = pgTable("line_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  gameDayId: uuid("game_day_id")
    .notNull()
    .references(() => gameDays.id, { onDelete: "cascade" }),
  playerId: uuid("player_id").references(() => players.id, { onDelete: "cascade" }),
  firstName: text("first_name"),
  lastName: text("last_name"),
  hostEntryId: uuid("host_entry_id"),
  source: entrySource("source").notNull().default("rsvp"),
  addedByAdminId: uuid("added_by_admin_id").references(() => admins.id, { onDelete: "set null" }),
  response: rsvpResponse("response").notNull(),
  lineKey: tstz("line_key"),
  respondedAt: tstz("responded_at").notNull().defaultNow(),
  arrivedAt: tstz("arrived_at"),
  attendance: attendanceStatus("attendance").notNull().default("unknown"),
  queueKey: tstz("queue_key"),
  queueTiebreak: integer("queue_tiebreak").notNull().default(0),
  courtState: courtState("court_state").notNull().default("waiting"),
  createdAt: createdAt(),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

export const games = pgTable("games", {
  id: uuid("id").primaryKey().defaultRandom(),
  gameDayId: uuid("game_day_id")
    .notNull()
    .references(() => gameDays.id, { onDelete: "cascade" }),
  number: smallint("number").notNull(),
  teamSize: smallint("team_size").notNull(),
  status: gameStatus("status").notNull().default("playing"),
  winner: teamSide("winner"),
  startedAt: tstz("started_at").notNull().defaultNow(),
  finishedAt: tstz("finished_at"),
  /** Set on a game created by a Who Won? tap: what that tap changed, so it can be undone. */
  undoSnapshot: jsonb("undo_snapshot").$type<UndoSnapshot>(),
  /** An admin set or changed this game's teams by hand. */
  teamsSetByAdmin: boolean("teams_set_by_admin").notNull().default(false),
  /** Running score (null until someone keeps score). */
  scoreA: smallint("score_a"),
  scoreB: smallint("score_b"),
  createdAt: createdAt(),
});

/** Previous queue position of every line entry a Who Won? tap moved. */
export type UndoSnapshot = {
  queue: { entryId: string; queueKey: string | null; queueTiebreak: number }[];
};

export const gamePlayers = pgTable(
  "game_players",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    lineEntryId: uuid("line_entry_id")
      .notNull()
      .references(() => lineEntries.id, { onDelete: "cascade" }),
    team: teamSide("team").notNull(),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.lineEntryId] })],
);

export const emailLog = pgTable("email_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  gameDayId: uuid("game_day_id")
    .notNull()
    .references(() => gameDays.id, { onDelete: "cascade" }),
  playerId: uuid("player_id")
    .notNull()
    .references(() => players.id, { onDelete: "cascade" }),
  kind: emailKind("kind").notNull(),
  dedupeKey: text("dedupe_key").notNull().default(""),
  /** What happened (who dropped / moved up), for the email text. */
  payload: jsonb("payload").$type<import("@/lib/email/templates").EmailDetails>().notNull().default({}),
  resendId: text("resend_id"),
  status: emailStatus("status").notNull().default("queued"),
  error: text("error"),
  createdAt: createdAt(),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});
