/**
 * The ONLY shape of game day data that is sent to browsers.
 * Built from an explicit, narrow row type, so phone numbers, emails, age and
 * birth dates can't leak even by accident. Shared by the server and client.
 */
import { FULL_TEAM_SIZE, ROSTER_SIZE } from "@/lib/line/constants";
import { courtQueue, tentativeTeams } from "@/lib/line/court";
import { canSayYes } from "@/lib/line/cutoff";
import { splitLine, type LineSplit, type RankedEntry } from "@/lib/line/order";

/** What the loader selects per line entry. Deliberately has no private columns. */
export type RosterRow = {
  entryId: string;
  hostEntryId: string | null;
  response: "yes" | "no";
  lineKey: Date | null;
  playerId: string | null;
  playerFirstName: string | null;
  playerLastName: string | null;
  /** Names for people without a player record (+1 guests, name-only walk-ins). */
  entryFirstName: string | null;
  entryLastName: string | null;
  heightIn: number | null;
  weightLb: number | null;
  /** Court state (game day). Not personal data. */
  courtState: "waiting" | "on_court";
  queueKey: Date | null;
  queueTiebreak: number;
};

/** A game of the day and who played on each side. */
export type GameRow = { id: string; number: number; status: "playing" | "done"; winner: "A" | "B" | null; teamSize: number };
export type GamePlayerRow = { gameId: string; entryId: string; team: "A" | "B" };

export type PublicTeamPlayer = { entryId: string; name: string; heightIn: number | null; isGuest: boolean };

export type PublicGame = {
  number: number;
  teamA: PublicTeamPlayer[];
  teamB: PublicTeamPlayer[];
  winner: "A" | "B" | null;
};

export type PublicCourt = {
  /** "before": nobody has played yet. "playing": an admin has recorded at least one result. */
  phase: "before" | "playing";
  /** The game on court now (or the tentative game 1). Null until 10 are in. */
  current: (PublicGame & { tentative: boolean; mode: "height" | "random" | null }) | null;
  /** The next team waiting to play the winners. */
  upNext: PublicTeamPlayer[];
  /** Everyone waiting after Up Next, in order. */
  restOfLine: PublicTeamPlayer[];
  /** Finished games, newest first. */
  history: PublicGame[];
  teamSize: number;
};

export type PublicRosterEntry = {
  entryId: string;
  /** "Marcus R." */
  name: string;
  isGuest: boolean;
  /** For a +1: who brought them ("Marcus R."). */
  broughtBy: string | null;
  heightIn: number | null;
  weightLb: number | null;
};

export type PublicGameDay = {
  id: string;
  code: string;
  startsAt: string;
  rsvpClosesAt: string;
  rsvpOpen: boolean;
  status: "scheduled" | "in_play" | "finished" | "canceled";
  location: { name: string; address: string; mapsUrl: string };
  rosterSize: number;
  count: number;
  needed: number;
  isConfirmed: boolean;
  inLine: PublicRosterEntry[];
  waiting: PublicRosterEntry[];
  court: PublicCourt;
  version: number;
};

export type ViewerStatus = "in" | "waiting" | "out" | "none";

export type Viewer = {
  playerId: string;
  /** The viewer's own line entry, if they've responded. */
  entryId: string | null;
  name: string;
  firstName: string;
  status: ViewerStatus;
  /** 1-based spot on the whole line (1–10 = in). */
  position: number | null;
  /** 1-based spot on the waiting list. */
  waitingPosition: number | null;
  guest: { entryId: string; name: string; firstName: string; lastName: string; status: "in" | "waiting" } | null;
};

export type GameDayState = {
  gameDay: PublicGameDay;
  viewer: Viewer | null;
};

export function shortName(firstName: string, lastName: string): string {
  const initial = lastName.trim().charAt(0).toUpperCase();
  return initial ? `${firstName.trim()} ${initial}.` : firstName.trim();
}

export function mapsUrl(name: string, address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}`)}`;
}

function rowName(row: RosterRow): { firstName: string; lastName: string } {
  return {
    firstName: row.playerFirstName ?? row.entryFirstName ?? "Player",
    lastName: row.playerLastName ?? row.entryLastName ?? "",
  };
}

export type BuildInput = {
  gameDay: {
    id: string;
    code: string;
    startsAt: Date;
    rsvpClosesAt: Date;
    status: PublicGameDay["status"];
    version: number;
  };
  location: { name: string; address: string };
  rows: readonly RosterRow[];
  games?: readonly GameRow[];
  gamePlayers?: readonly GamePlayerRow[];
  rosterSize?: number;
  viewer: { id: string; firstName: string; lastName: string } | null;
  now: Date;
};

export function buildGameDayState({
  gameDay,
  location,
  rows,
  games = [],
  gamePlayers = [],
  rosterSize = ROSTER_SIZE,
  viewer,
  now,
}: BuildInput): GameDayState {
  const byId = new Map(rows.map((row) => [row.entryId, row]));
  const split = splitLine(
    rows.map((row) => ({
      id: row.entryId,
      hostEntryId: row.hostEntryId,
      response: row.response,
      lineKey: row.lineKey,
    })),
    rosterSize,
  );

  const toPublic = (entry: RankedEntry): PublicRosterEntry => {
    const row = byId.get(entry.id) as RosterRow;
    const { firstName, lastName } = rowName(row);
    const host = row.hostEntryId ? byId.get(row.hostEntryId) : undefined;
    return {
      entryId: row.entryId,
      name: shortName(firstName, lastName),
      isGuest: row.hostEntryId !== null,
      broughtBy: host ? shortName(rowName(host).firstName, rowName(host).lastName) : null,
      heightIn: row.heightIn,
      weightLb: row.weightLb,
    };
  };

  const publicGameDay: PublicGameDay = {
    id: gameDay.id,
    code: gameDay.code,
    startsAt: gameDay.startsAt.toISOString(),
    rsvpClosesAt: gameDay.rsvpClosesAt.toISOString(),
    rsvpOpen: canSayYes(now, gameDay.rsvpClosesAt),
    status: gameDay.status,
    location: { name: location.name, address: location.address, mapsUrl: mapsUrl(location.name, location.address) },
    rosterSize,
    count: split.count,
    needed: split.needed,
    isConfirmed: split.isConfirmed,
    inLine: split.inLine.map(toPublic),
    waiting: split.waiting.map(toPublic),
    court: buildCourt({ gameDayId: gameDay.id, rows, byId, split, games, gamePlayers }),
    version: gameDay.version,
  };

  return { gameDay: publicGameDay, viewer: viewer ? buildViewer(viewer, rows, split) : null };
}

function buildCourt({
  gameDayId,
  rows,
  byId,
  split,
  games,
  gamePlayers,
}: {
  gameDayId: string;
  rows: readonly RosterRow[];
  byId: ReadonlyMap<string, RosterRow>;
  split: LineSplit;
  games: readonly GameRow[];
  gamePlayers: readonly GamePlayerRow[];
}): PublicCourt {
  const onLine = new Set(split.ranked.map((entry) => entry.id));
  const player = (entryId: string): PublicTeamPlayer | null => {
    const row = byId.get(entryId);
    if (!row) return null;
    const { firstName, lastName } = rowName(row);
    return { entryId, name: shortName(firstName, lastName), heightIn: row.heightIn, isGuest: row.hostEntryId !== null };
  };
  const players = (ids: readonly string[]) => ids.map(player).filter((p): p is PublicTeamPlayer => p !== null);
  const side = (game: GameRow, team: "A" | "B", onlyOnLine: boolean) =>
    players(
      gamePlayers
        .filter((gp) => gp.gameId === game.id && gp.team === team && (!onlyOnLine || onLine.has(gp.entryId)))
        .map((gp) => gp.entryId),
    );

  const history = games
    .filter((game) => game.status === "done")
    .sort((a, b) => b.number - a.number)
    .map((game) => ({ number: game.number, teamA: side(game, "A", false), teamB: side(game, "B", false), winner: game.winner }));

  const playing = games.find((game) => game.status === "playing");
  if (playing) {
    const queue = players(
      courtQueue(
        rows.map((row) => ({
          id: row.entryId,
          onLine: onLine.has(row.entryId),
          courtState: row.courtState,
          queueKey: row.queueKey,
          queueTiebreak: row.queueTiebreak,
          lineKey: row.lineKey,
        })),
      ),
    );
    return {
      phase: "playing",
      current: {
        number: playing.number,
        teamA: side(playing, "A", true),
        teamB: side(playing, "B", true),
        winner: null,
        tentative: false,
        mode: null,
      },
      upNext: queue.slice(0, playing.teamSize),
      restOfLine: queue.slice(playing.teamSize),
      history,
      teamSize: playing.teamSize,
    };
  }

  const teamSize = FULL_TEAM_SIZE;
  const waiting = players(split.waiting.map((entry) => entry.id));
  if (!split.isConfirmed) {
    return { phase: "before", current: null, upNext: waiting.slice(0, teamSize), restOfLine: waiting.slice(teamSize), history, teamSize };
  }
  // Same seeded draw the admin's first Who Won? tap saves as game 1.
  const teams = tentativeTeams(
    gameDayId,
    split.inLine.map((entry) => ({ id: entry.id, heightIn: byId.get(entry.id)?.heightIn ?? null })),
  );
  return {
    phase: "before",
    current: { number: 1, teamA: players(teams.teamA), teamB: players(teams.teamB), winner: null, tentative: true, mode: teams.mode },
    upNext: waiting.slice(0, teamSize),
    restOfLine: waiting.slice(teamSize),
    history,
    teamSize,
  };
}

function buildViewer(
  viewer: { id: string; firstName: string; lastName: string },
  rows: readonly RosterRow[],
  split: ReturnType<typeof splitLine>,
): Viewer {
  const spot = (entryId: string) => {
    const index = split.ranked.findIndex((entry) => entry.id === entryId);
    return index === -1 ? null : index + 1;
  };

  const own = rows.find((row) => row.playerId === viewer.id);
  const position = own ? spot(own.entryId) : null;
  let status: ViewerStatus = "none";
  if (position !== null) status = position <= split.inLine.length ? "in" : "waiting";
  else if (own?.response === "no") status = "out";

  const guestRow = own ? rows.find((row) => row.hostEntryId === own.entryId) : undefined;
  const guestPosition = guestRow ? spot(guestRow.entryId) : null;
  const guest =
    guestRow && guestPosition !== null
      ? {
          entryId: guestRow.entryId,
          name: shortName(rowName(guestRow).firstName, rowName(guestRow).lastName),
          firstName: rowName(guestRow).firstName,
          lastName: rowName(guestRow).lastName,
          status: guestPosition <= split.inLine.length ? ("in" as const) : ("waiting" as const),
        }
      : null;

  return {
    playerId: viewer.id,
    entryId: own?.entryId ?? null,
    name: shortName(viewer.firstName, viewer.lastName),
    firstName: viewer.firstName,
    status,
    position,
    waitingPosition: status === "waiting" && position !== null ? position - split.inLine.length : null,
    guest,
  };
}
