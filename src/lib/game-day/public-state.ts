/**
 * The ONLY shape of game day data that is sent to browsers.
 * Built from an explicit, narrow row type, so phone numbers, emails, age and
 * birth dates can't leak even by accident. Shared by the server and client.
 */
import { ROSTER_SIZE } from "@/lib/line/constants";
import { canSayYes } from "@/lib/line/cutoff";
import { splitLine, type RankedEntry } from "@/lib/line/order";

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
  rosterSize?: number;
  viewer: { id: string; firstName: string; lastName: string } | null;
  now: Date;
};

export function buildGameDayState({
  gameDay,
  location,
  rows,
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
    version: gameDay.version,
  };

  return { gameDay: publicGameDay, viewer: viewer ? buildViewer(viewer, rows, split) : null };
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
