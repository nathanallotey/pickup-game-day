/**
 * What admins see when managing a game day's line. Like the public state,
 * built from the narrow RosterRow (no phone, email or age), but with full
 * names and the people who said No, so a mistaken No can be undone.
 */
import { ROSTER_SIZE } from "@/lib/line/constants";
import { splitLine } from "@/lib/line/order";
import type { RosterRow } from "./public-state";

export type AdminEntry = {
  entryId: string;
  name: string;
  isGuest: boolean;
  broughtBy: string | null;
  status: "in" | "waiting" | "out";
  /** 1-based spot on the line (in/waiting), null when out. */
  position: number | null;
  /** For an out guest: can they be restored (is their host on the line)? */
  canRestore: boolean;
  attendance: "unknown" | "present" | "no_show";
  arrivedAt: string | null;
  isWalkIn: boolean;
};

export type AdminLine = {
  inLine: AdminEntry[];
  waiting: AdminEntry[];
  out: AdminEntry[];
  count: number;
  rosterSize: number;
  isConfirmed: boolean;
};

function fullName(row: RosterRow): string {
  const first = row.playerFirstName ?? row.entryFirstName ?? "Player";
  const last = row.playerLastName ?? row.entryLastName ?? "";
  return `${first} ${last}`.trim();
}

export function buildAdminLine(rows: readonly RosterRow[], rosterSize = ROSTER_SIZE): AdminLine {
  const byId = new Map(rows.map((row) => [row.entryId, row]));
  const split = splitLine(
    rows.map((row) => ({ id: row.entryId, hostEntryId: row.hostEntryId, response: row.response, lineKey: row.lineKey })),
    rosterSize,
  );
  const onLine = new Set(split.ranked.map((entry) => entry.id));

  const toEntry = (row: RosterRow, status: AdminEntry["status"], position: number | null): AdminEntry => {
    const host = row.hostEntryId ? byId.get(row.hostEntryId) : undefined;
    return {
      entryId: row.entryId,
      name: fullName(row),
      isGuest: row.hostEntryId !== null,
      broughtBy: host ? fullName(host) : null,
      status,
      position,
      canRestore: status === "out" && (row.hostEntryId === null || onLine.has(row.hostEntryId)),
      attendance: row.attendance,
      arrivedAt: row.attendance === "present" && row.arrivedAt ? row.arrivedAt.toISOString() : null,
      isWalkIn: row.source === "walk_in",
    };
  };

  const ranked = split.ranked.map((entry, index) =>
    toEntry(byId.get(entry.id) as RosterRow, index < rosterSize ? "in" : "waiting", index + 1),
  );
  const out = rows
    .filter((row) => !onLine.has(row.entryId))
    .sort((a, b) => fullName(a).localeCompare(fullName(b)))
    .map((row) => toEntry(row, "out", null));

  return {
    inLine: ranked.filter((entry) => entry.status === "in"),
    waiting: ranked.filter((entry) => entry.status === "waiting"),
    out,
    count: split.count,
    rosterSize,
    isConfirmed: split.isConfirmed,
  };
}
