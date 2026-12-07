/**
 * The ONLY shape of game day data that is sent to browsers.
 * Built from an explicit, narrow row type, so phone numbers, emails, age and
 * birth dates can't leak even by accident. Shared by the server and client.
 */
import { arrivalOrder, canCheckIn, checkInWindow, gameOneFromArrivals } from "@/lib/line/arrival";
import { DEFAULT_TEAM_SIZE } from "@/lib/line/constants";
import { courtQueue, tentativeTeams } from "@/lib/line/court";
import { canOfferFourOnFour, nextTeamSize, reducedTeamSize, sizeRulesFor } from "@/lib/line/game-size";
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
  /** Court state and attendance (game day). Not personal data. */
  courtState: "waiting" | "on_court";
  queueKey: Date | null;
  queueTiebreak: number;
  attendance: "unknown" | "present" | "no_show";
  arrivedAt: Date | null;
  source: "rsvp" | "walk_in";
};

/** A game of the day and who played on each side. */
export type GameRow = {
  id: string;
  number: number;
  status: "playing" | "done";
  winner: "A" | "B" | null;
  teamSize: number;
  teamsSetByAdmin?: boolean;
  scoreA?: number | null;
  scoreB?: number | null;
};
export type GamePlayerRow = { gameId: string; entryId: string; team: "A" | "B" };

export type PublicTeamPlayer = { entryId: string; name: string; heightIn: number | null; isGuest: boolean };

export type PublicGame = {
  number: number;
  teamA: PublicTeamPlayer[];
  teamB: PublicTeamPlayer[];
  winner: "A" | "B" | null;
  /** Score kept by an admin or the creator; null if nobody kept score. */
  scoreA: number | null;
  scoreB: number | null;
};

export type PublicArrival = PublicTeamPlayer & { arrivedAt: string };

export type PublicCourt = {
  /** "before": nobody has played yet. "playing": an admin has recorded at least one result. */
  phase: "before" | "playing";
  /**
   * Where game 1's teams come from: "rsvp" (tentative, before anyone's here) or
   * "arrivals" (the first 10 to check in, as SPEC.md says).
   */
  source: "rsvp" | "arrivals";
  checkIn: { open: boolean; opensAt: string; closesAt: string };
  /** Everyone here, first to arrive first. */
  here: PublicArrival[];
  /** The game on court now (or the tentative game 1). Null until 10 are in. */
  current: (PublicGame & { tentative: boolean; mode: "height" | "random" | null; setByAdmin?: boolean }) | null;
  /** The next team waiting to play the winners. */
  upNext: PublicTeamPlayer[];
  /** Everyone waiting after Up Next, in order. */
  restOfLine: PublicTeamPlayer[];
  /** Finished games, newest first. */
  history: PublicGame[];
  /** The game day's game type: 3, 4 or 5 a side. */
  gameTeamSize: number;
  /** Players per side when running one size smaller (4 in a 5-on-5 game day), or null for 3 on 3. */
  reducedTeamSize: number | null;
  /** Players per side in the next game (or game 1): the game type, or one smaller while that's running. */
  teamSize: number;
  /** Players per side in the game on court now (null before games start). */
  currentTeamSize: number | null;
  /** Admin turned on "run one size smaller" (e.g. 4 on 4) for this game day. */
  allowFourOnFour: boolean;
  /** Not enough for full size but enough for one smaller (8 or 9 for 5 on 5): admins may run it. */
  canOfferFourOnFour: boolean;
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
  /** Game type: 3, 4 or 5 a side. */
  teamSize: number;
  /** Listed on /active-gamedays. */
  isPublic: boolean;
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
  /** Checked in ("I'm here") / marked present. */
  checkedIn: boolean;
  /** 1-based place in arrival order. */
  arrivalPosition: number | null;
  name: string;
  firstName: string;
  status: ViewerStatus;
  /** 1-based spot on the whole line (1–10 = in). */
  position: number | null;
  /** 1-based spot on the waiting list. */
  waitingPosition: number | null;
  guest: {
    entryId: string;
    name: string;
    firstName: string;
    lastName: string;
    status: "in" | "waiting";
    checkedIn: boolean;
  } | null;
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
    allowFourOnFour?: boolean;
    /** Game type: 3, 4 or 5 a side (default 5). */
    teamSize?: number;
    isPublic?: boolean;
  };
  location: { name: string; address: string };
  rows: readonly RosterRow[];
  games?: readonly GameRow[];
  gamePlayers?: readonly GamePlayerRow[];
  viewer: { id: string; firstName: string; lastName: string } | null;
  now: Date;
};

export function buildGameDayState({
  gameDay,
  location,
  rows,
  games = [],
  gamePlayers = [],
  viewer,
  now,
}: BuildInput): GameDayState {
  const gameTeamSize = gameDay.teamSize ?? DEFAULT_TEAM_SIZE;
  const rules = sizeRulesFor(gameTeamSize);
  const { rosterSize } = rules;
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
    teamSize: gameTeamSize,
    isPublic: gameDay.isPublic ?? false,
    status: gameDay.status,
    location: { name: location.name, address: location.address, mapsUrl: mapsUrl(location.name, location.address) },
    rosterSize,
    count: split.count,
    needed: split.needed,
    isConfirmed: split.isConfirmed,
    inLine: split.inLine.map(toPublic),
    waiting: split.waiting.map(toPublic),
    court: buildCourt({
      gameDayId: gameDay.id,
      startsAt: gameDay.startsAt,
      now,
      rows,
      byId,
      split,
      games,
      gamePlayers,
      rules,
      allowFourOnFour: gameDay.allowFourOnFour ?? false,
    }),
    version: gameDay.version,
  };

  return {
    gameDay: publicGameDay,
    viewer: viewer ? buildViewer(viewer, rows, split, publicGameDay.court.here) : null,
  };
}

function buildCourt({
  gameDayId,
  startsAt,
  now,
  rows,
  byId,
  split,
  games,
  gamePlayers,
  rules,
  allowFourOnFour,
}: {
  gameDayId: string;
  startsAt: Date;
  now: Date;
  rows: readonly RosterRow[];
  byId: ReadonlyMap<string, RosterRow>;
  split: LineSplit;
  games: readonly GameRow[];
  gamePlayers: readonly GamePlayerRow[];
  rules: { rosterSize: number; reducedRosterMin: number };
  allowFourOnFour: boolean;
}): PublicCourt {
  const onLine = new Set(split.ranked.map((entry) => entry.id));
  const isHere = (row: RosterRow) => onLine.has(row.entryId) && row.attendance === "present";
  const hereIds = new Set(rows.filter(isHere).map((row) => row.entryId));

  const player = (entryId: string): PublicTeamPlayer | null => {
    const row = byId.get(entryId);
    if (!row) return null;
    const { firstName, lastName } = rowName(row);
    return { entryId, name: shortName(firstName, lastName), heightIn: row.heightIn, isGuest: row.hostEntryId !== null };
  };
  const players = (ids: readonly string[]) => ids.map(player).filter((p): p is PublicTeamPlayer => p !== null);
  // Current game: only people still here. History: everyone who played.
  const side = (game: GameRow, team: "A" | "B", onlyHere: boolean) =>
    players(
      gamePlayers
        .filter((gp) => gp.gameId === game.id && gp.team === team && (!onlyHere || hereIds.has(gp.entryId)))
        .map((gp) => gp.entryId),
    );

  const arrivals = arrivalOrder(
    rows.map((row) => ({ id: row.entryId, onLine: onLine.has(row.entryId), present: isHere(row), arrivedAt: row.arrivedAt })),
  );
  const here: PublicArrival[] = players(arrivals).map((p) => ({
    ...p,
    arrivedAt: (byId.get(p.entryId)?.arrivedAt as Date).toISOString(),
  }));
  const window = checkInWindow(startsAt);
  const checkIn = { open: canCheckIn(now, startsAt), opensAt: window.opensAt.toISOString(), closesAt: window.closesAt.toISOString() };

  const history = games
    .filter((game) => game.status === "done")
    .sort((a, b) => b.number - a.number)
    .map((game) => ({
      number: game.number,
      teamA: side(game, "A", false),
      teamB: side(game, "B", false),
      winner: game.winner,
      scoreA: game.scoreA ?? null,
      scoreB: game.scoreB ?? null,
    }));
  const sizes = {
    gameTeamSize: rules.rosterSize / 2,
    reducedTeamSize: reducedTeamSize(rules),
    allowFourOnFour,
    canOfferFourOnFour: canOfferFourOnFour(here.length, rules),
  };
  const common = { checkIn, here, history, ...sizes };
  const sizeFromHere = nextTeamSize(here.length, allowFourOnFour, rules);

  const playing = games.find((game) => game.status === "playing");
  if (playing) {
    const queue = players(
      courtQueue(
        rows.map((row) => ({
          id: row.entryId,
          onLine: onLine.has(row.entryId),
          present: isHere(row),
          courtState: row.courtState,
          queueKey: row.queueKey,
          queueTiebreak: row.queueTiebreak,
          lineKey: row.lineKey,
        })),
      ),
    );
    return {
      ...common,
      phase: "playing",
      source: "arrivals",
      current: {
        number: playing.number,
        teamA: side(playing, "A", true),
        teamB: side(playing, "B", true),
        winner: null,
        scoreA: playing.scoreA ?? null,
        scoreB: playing.scoreB ?? null,
        tentative: false,
        mode: null,
        setByAdmin: playing.teamsSetByAdmin ?? false,
      },
      upNext: queue.slice(0, sizeFromHere ?? playing.teamSize),
      restOfLine: queue.slice(sizeFromHere ?? playing.teamSize),
      teamSize: sizeFromHere ?? playing.teamSize,
      currentTeamSize: playing.teamSize,
    };
  }

  const teamSize = rules.rosterSize / 2;
  const heights = (ids: readonly string[]) => ids.map((id) => ({ id, heightIn: byId.get(id)?.heightIn ?? null }));

  // Game day: once people start checking in (or the window opens), game 1 is the first 10 here.
  if (checkIn.open || arrivals.length > 0) {
    const gameOneSize = sizeFromHere ?? teamSize;
    const gameOne = sizeFromHere === null ? null : gameOneFromArrivals(arrivals, gameOneSize * 2);
    if (!gameOne) {
      return { ...common, phase: "before", source: "arrivals", current: null, upNext: [], restOfLine: [], teamSize: gameOneSize, currentTeamSize: null };
    }
    // Same seeded draw the admin's first Who Won? tap saves as game 1.
    const teams = tentativeTeams(gameDayId, heights(gameOne.players));
    const waiting = players(gameOne.waiting);
    return {
      ...common,
      phase: "before",
      source: "arrivals",
      current: { number: 1, teamA: players(teams.teamA), teamB: players(teams.teamB), winner: null, scoreA: null, scoreB: null, tentative: true, mode: teams.mode },
      upNext: waiting.slice(0, gameOneSize),
      restOfLine: waiting.slice(gameOneSize),
      teamSize: gameOneSize,
      currentTeamSize: null,
    };
  }

  // Before game day: a preview from the RSVP line once 10 are in.
  const waiting = players(split.waiting.map((entry) => entry.id));
  if (!split.isConfirmed) {
    return { ...common, phase: "before", source: "rsvp", current: null, upNext: waiting.slice(0, teamSize), restOfLine: waiting.slice(teamSize), teamSize, currentTeamSize: null };
  }
  const teams = tentativeTeams(gameDayId, heights(split.inLine.map((entry) => entry.id)));
  return {
    ...common,
    phase: "before",
    source: "rsvp",
    current: { number: 1, teamA: players(teams.teamA), teamB: players(teams.teamB), winner: null, scoreA: null, scoreB: null, tentative: true, mode: teams.mode },
    upNext: waiting.slice(0, teamSize),
    restOfLine: waiting.slice(teamSize),
    teamSize,
    currentTeamSize: null,
  };
}

function buildViewer(
  viewer: { id: string; firstName: string; lastName: string },
  rows: readonly RosterRow[],
  split: ReturnType<typeof splitLine>,
  here: readonly PublicArrival[],
): Viewer {
  const spot = (entryId: string) => {
    const index = split.ranked.findIndex((entry) => entry.id === entryId);
    return index === -1 ? null : index + 1;
  };
  const arrivalSpot = (entryId: string) => {
    const index = here.findIndex((arrival) => arrival.entryId === entryId);
    return index === -1 ? null : index + 1;
  };

  const own = rows.find((row) => row.playerId === viewer.id);
  const position = own ? spot(own.entryId) : null;
  let status: ViewerStatus = "none";
  if (position !== null) status = position <= split.inLine.length ? "in" : "waiting";
  else if (own?.response === "no") status = "out";
  const arrivalPosition = own ? arrivalSpot(own.entryId) : null;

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
          checkedIn: arrivalSpot(guestRow.entryId) !== null,
        }
      : null;

  return {
    playerId: viewer.id,
    entryId: own?.entryId ?? null,
    checkedIn: arrivalPosition !== null,
    arrivalPosition,
    name: shortName(viewer.firstName, viewer.lastName),
    firstName: viewer.firstName,
    status,
    position,
    waitingPosition: status === "waiting" && position !== null ? position - split.inLine.length : null,
    guest,
  };
}
