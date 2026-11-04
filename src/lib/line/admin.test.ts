import { describe, expect, it } from "vitest";
import { adminRemove, adminRestore } from "./admin";
import { splitLine } from "./order";
import { addGuest, diffLine, sayNo, sayYes } from "./rsvp";
import { OPEN_UNTIL, at, ids, unwrap, yesInOrder } from "./test-helpers";
import type { LineEntry } from "./types";

describe("admin: remove a player", () => {
  it("takes them off the line and moves the next waiting player up", () => {
    const before = yesInOrder(11);
    const after = unwrap(adminRemove(before, "p03"));
    expect(diffLine(before, after).events).toEqual([
      { type: "dropped_from_in", entryId: "p03" },
      { type: "moved_up", entryId: "p11" },
    ]);
  });

  it("removes their +1 too", () => {
    const { entries } = unwrap(addGuest(yesInOrder(3), { hostEntryId: "p01", newGuestId: "g", now: at(20), rsvpClosesAt: OPEN_UNTIL }));
    expect(ids(splitLine(unwrap(adminRemove(entries, "p01"))).ranked)).toEqual(["p02", "p03"]);
  });

  it("can remove just a guest", () => {
    const { entries } = unwrap(addGuest(yesInOrder(3), { hostEntryId: "p01", newGuestId: "g", now: at(20), rsvpClosesAt: OPEN_UNTIL }));
    expect(ids(splitLine(unwrap(adminRemove(entries, "g"))).ranked)).toEqual(["p01", "p02", "p03"]);
  });

  it("rejects an unknown entry", () => {
    expect(adminRemove(yesInOrder(2), "nobody")).toEqual({ ok: false, error: "unknown_entry" });
  });
});

describe("admin: fix a mistaken No", () => {
  it("puts them back in their original spot", () => {
    const dropped = unwrap(sayNo(yesInOrder(5), { entryId: "p02" }));
    const restored = unwrap(adminRestore(dropped, { entryId: "p02", now: at(99) }));
    expect(ids(splitLine(restored).ranked)).toEqual(["p01", "p02", "p03", "p04", "p05"]);
  });

  it("restoring into the first 10 bumps #10 to the waiting list", () => {
    const dropped = unwrap(sayNo(yesInOrder(11), { entryId: "p01" })); // p11 moved up
    const restored = unwrap(adminRestore(dropped, { entryId: "p01", now: at(99) }));
    expect(diffLine(dropped, restored).events).toEqual([{ type: "bumped_to_waiting", entryId: "p11" }]);
  });

  it("someone who never said Yes goes to the end", () => {
    const entries: LineEntry[] = [
      ...yesInOrder(3),
      { id: "never", hostEntryId: null, response: "no", lineKey: null },
    ];
    const restored = unwrap(adminRestore(entries, { entryId: "never", now: at(99) }));
    expect(ids(splitLine(restored).ranked)).toEqual(["p01", "p02", "p03", "never"]);
  });

  it("works after the RSVP cutoff", () => {
    const dropped = unwrap(sayNo(yesInOrder(3), { entryId: "p01" }));
    const afterCutoff = new Date(OPEN_UNTIL.getTime() + 60 * 60_000);
    expect(adminRestore(dropped, { entryId: "p01", now: afterCutoff }).ok).toBe(true);
  });

  it("a guest can only come back if their host is on the line", () => {
    const { entries } = unwrap(addGuest(yesInOrder(2), { hostEntryId: "p01", newGuestId: "g", now: at(20), rsvpClosesAt: OPEN_UNTIL }));
    const bothOut = unwrap(sayNo(entries, { entryId: "p01" }));
    expect(adminRestore(bothOut, { entryId: "g", now: at(99) })).toEqual({ ok: false, error: "host_not_on_line" });
    const hostBack = unwrap(adminRestore(bothOut, { entryId: "p01", now: at(99) }));
    expect(adminRestore(hostBack, { entryId: "g", now: at(99) }).ok).toBe(true);
  });

  it("rejects someone already on the line", () => {
    expect(adminRestore(yesInOrder(2), { entryId: "p01", now: at(99) })).toEqual({ ok: false, error: "already_on_line" });
  });

  it("a player who taps Yes again themselves still goes to the end (not their old spot)", () => {
    const dropped = unwrap(sayNo(yesInOrder(3), { entryId: "p01" }));
    const back = unwrap(sayYes(dropped, { entryId: "p01", now: at(50), rsvpClosesAt: OPEN_UNTIL }));
    expect(ids(splitLine(back).ranked)).toEqual(["p02", "p03", "p01"]);
  });
});
