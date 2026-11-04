import { describe, expect, it } from "vitest";
import { buildAdminLine } from "./admin-view";
import type { RosterRow } from "./public-state";

const base = Date.parse("2026-11-02T20:00:00Z");
const row = (n: number, extra: Partial<RosterRow> = {}): RosterRow => ({
  entryId: `e${n}`,
  hostEntryId: null,
  response: "yes",
  lineKey: new Date(base + n * 60_000),
  playerId: `p${n}`,
  playerFirstName: `First${n}`,
  playerLastName: `Last${n}`,
  entryFirstName: null,
  entryLastName: null,
  heightIn: null,
  weightLb: null,
  courtState: "waiting",
  queueKey: null,
  queueTiebreak: 0,
    attendance: "unknown",
    arrivedAt: null,
    source: "rsvp",
  ...extra,
});
const guestOf = (n: number, host: number, extra: Partial<RosterRow> = {}): RosterRow =>
  row(n, { playerId: null, playerFirstName: null, playerLastName: null, entryFirstName: "Guest", entryLastName: `G${n}`, hostEntryId: `e${host}`, ...extra });

describe("admin line view", () => {
  it("splits in / waiting / out with full names and positions", () => {
    const rows = [...Array.from({ length: 11 }, (_, i) => row(i + 1)), row(12, { response: "no" })];
    const view = buildAdminLine(rows);
    expect(view.inLine).toHaveLength(10);
    expect(view.waiting).toEqual([expect.objectContaining({ name: "First11 Last11", status: "waiting", position: 11 })]);
    expect(view.out).toEqual([expect.objectContaining({ name: "First12 Last12", status: "out", position: null, canRestore: true })]);
    expect(view.isConfirmed).toBe(true);
  });

  it("an out guest can only be restored while their host is on the line", () => {
    const hostIn = buildAdminLine([row(1), guestOf(2, 1, { response: "no" })]);
    expect(hostIn.out[0]).toMatchObject({ isGuest: true, broughtBy: "First1 Last1", canRestore: true });

    const hostOut = buildAdminLine([row(1, { response: "no" }), guestOf(2, 1, { response: "no" })]);
    expect(hostOut.out.find((e) => e.isGuest)?.canRestore).toBe(false);
  });

  it("never carries phone, email, or age", () => {
    const leaky = { ...row(1), phoneE164: "+17135550101", email: "x@example.com", age: 30 } as RosterRow;
    expect(JSON.stringify(buildAdminLine([leaky]))).not.toMatch(/7135550101|example\.com|"age"/);
  });
});
