import { describe, expect, it } from "vitest";
import { splitLine } from "./order";
import { addGuest, diffLine, diffRosterChange, removeGuest, sayNo, sayYes } from "./rsvp";
import { OPEN_UNTIL, at, ids, unwrap, yesInOrder } from "./test-helpers";
import type { LineEntry } from "./types";

const open = { rsvpClosesAt: OPEN_UNTIL };

function drop(entries: LineEntry[], entryId: string) {
  const after = unwrap(sayNo(entries, { entryId }));
  return { after, change: diffLine(entries, after) };
}

describe("saying Yes", () => {
  it("adds a new player to the end of the line", () => {
    const before = yesInOrder(3);
    const after = unwrap(sayYes(before, { entryId: "new", now: at(50), ...open }));
    expect(ids(splitLine(after).ranked)).toEqual(["p01", "p02", "p03", "new"]);
  });

  it("keeps your spot if you tap Yes again", () => {
    const before = yesInOrder(3);
    const after = unwrap(sayYes(before, { entryId: "p01", now: at(50), ...open }));
    expect(ids(splitLine(after).ranked)).toEqual(["p01", "p02", "p03"]);
  });

  it("sends you to the end if you said No and then Yes again", () => {
    const dropped = unwrap(sayNo(yesInOrder(3), { entryId: "p01" }));
    const back = unwrap(sayYes(dropped, { entryId: "p01", now: at(50), ...open }));
    expect(ids(splitLine(back).ranked)).toEqual(["p02", "p03", "p01"]);
  });

  it("confirms the game day on exactly the 10th Yes", () => {
    const nine = yesInOrder(9);
    const ten = unwrap(sayYes(nine, { entryId: "p10", now: at(20), ...open }));
    const change = diffLine(nine, ten);
    expect(change.events).toEqual([{ type: "became_confirmed" }]);
    expect(change.after.inLine).toHaveLength(10);
    expect(change.after.waiting).toEqual([]);
  });

  it("puts the 11th Yes on the waiting list without other events", () => {
    const ten = yesInOrder(10);
    const eleven = unwrap(sayYes(ten, { entryId: "p11", now: at(20), ...open }));
    const change = diffLine(ten, eleven);
    expect(change.events).toEqual([]);
    expect(ids(change.after.waiting)).toEqual(["p11"]);
  });
});

describe("moving people up when someone in the first 10 drops", () => {
  it("9 then a drop: down to 8, still not confirmed, nobody moves up", () => {
    const { change } = drop(yesInOrder(9), "p04");
    expect(change.events).toEqual([{ type: "dropped_from_in", entryId: "p04" }]);
    expect(change.before.isConfirmed).toBe(false); // so no "someone dropped" email
    expect(change.after.count).toBe(8);
    expect(change.after.needed).toBe(2);
    expect(change.after.isConfirmed).toBe(false);
  });

  it("exactly 10, then a drop with nobody waiting: back to Not confirmed", () => {
    const { change } = drop(yesInOrder(10), "p10");
    expect(change.events).toEqual([
      { type: "became_unconfirmed" },
      { type: "dropped_from_in", entryId: "p10" },
    ]);
    expect(change.after.needed).toBe(1);
  });

  it("with 3 waiting: the first waiting person moves up, the others shift forward", () => {
    const { change } = drop(yesInOrder(13), "p02");
    expect(change.events).toEqual([
      { type: "dropped_from_in", entryId: "p02" },
      { type: "moved_up", entryId: "p11" },
    ]);
    expect(change.after.isConfirmed).toBe(true);
    expect(ids(change.after.inLine)).toEqual(["p01", "p03", "p04", "p05", "p06", "p07", "p08", "p09", "p10", "p11"]);
    expect(ids(change.after.waiting)).toEqual(["p12", "p13"]);
  });

  it("someone on the waiting list dropping changes nothing for the first 10", () => {
    const { change } = drop(yesInOrder(13), "p12");
    expect(change.events).toEqual([]);
    expect(ids(change.after.waiting)).toEqual(["p11", "p13"]);
  });
});

describe("+1 guests", () => {
  it("a guest added at sign-up lands directly behind their host", () => {
    let entries = yesInOrder(3);
    entries = unwrap(sayYes(entries, { entryId: "host", now: at(10), ...open }));
    entries = unwrap(addGuest(entries, { hostEntryId: "host", newGuestId: "guest", now: at(10), ...open })).entries;
    entries = unwrap(sayYes(entries, { entryId: "p99", now: at(11), ...open }));
    expect(ids(splitLine(entries).ranked)).toEqual(["p01", "p02", "p03", "host", "guest", "p99"]);
  });

  it("a guest added later goes to the end of the line, not ahead of people who signed up since", () => {
    let entries = unwrap(sayYes([], { entryId: "host", now: at(1), ...open }));
    entries = [...entries, ...yesInOrder(3, 1)]; // p01–p03 at minutes 2–4
    entries = unwrap(addGuest(entries, { hostEntryId: "host", newGuestId: "guest", now: at(9), ...open })).entries;
    expect(ids(splitLine(entries).ranked)).toEqual(["host", "p01", "p02", "p03", "guest"]);
  });

  it("a guest counts toward the 10 and can be the 10th that confirms", () => {
    const nine = yesInOrder(9);
    const { entries } = unwrap(addGuest(nine, { hostEntryId: "p01", newGuestId: "g01", now: at(20), ...open }));
    expect(diffLine(nine, entries).events).toEqual([{ type: "became_confirmed" }]);
  });

  it("allows only one guest per player", () => {
    const { entries } = unwrap(addGuest(yesInOrder(2), { hostEntryId: "p01", newGuestId: "g1", now: at(20), ...open }));
    const second = addGuest(entries, { hostEntryId: "p01", newGuestId: "g2", now: at(21), ...open });
    expect(second).toEqual({ ok: false, error: "guest_limit" });
  });

  it("needs the host to be on the line", () => {
    const entries = unwrap(sayNo(yesInOrder(2), { entryId: "p01" }));
    expect(addGuest(entries, { hostEntryId: "p01", newGuestId: "g", now: at(20), ...open })).toEqual({
      ok: false,
      error: "host_not_on_line",
    });
    expect(addGuest(entries, { hostEntryId: "nobody", newGuestId: "g", now: at(20), ...open })).toEqual({
      ok: false,
      error: "unknown_entry",
    });
  });

  it("a guest can't bring a guest", () => {
    const { entries } = unwrap(addGuest(yesInOrder(1), { hostEntryId: "p01", newGuestId: "g", now: at(20), ...open }));
    expect(addGuest(entries, { hostEntryId: "g", newGuestId: "gg", now: at(21), ...open })).toEqual({
      ok: false,
      error: "guest_cannot_bring_guest",
    });
  });

  it("a +1 whose host drops is dropped too, and two waiting players move up", () => {
    let entries = yesInOrder(8); // p01–p08 at minutes 1–8
    entries = unwrap(sayYes(entries, { entryId: "host", now: at(9), ...open }));
    entries = unwrap(addGuest(entries, { hostEntryId: "host", newGuestId: "guest", now: at(9), ...open })).entries;
    entries = [...entries, ...yesInOrder(3, 10).map((e) => ({ ...e, id: `w${e.id}` }))]; // wp01–wp03 waiting

    const before = splitLine(entries);
    expect(ids(before.inLine).slice(-2)).toEqual(["host", "guest"]);
    expect(ids(before.waiting)).toEqual(["wp01", "wp02", "wp03"]);

    const { after, change } = drop(entries, "host");
    expect(after.find((e) => e.id === "guest")?.response).toBe("no");
    expect(change.events).toEqual([
      { type: "dropped_from_in", entryId: "host" },
      { type: "dropped_from_in", entryId: "guest" },
      { type: "moved_up", entryId: "wp01" },
      { type: "moved_up", entryId: "wp02" },
    ]);
    expect(ids(change.after.waiting)).toEqual(["wp03"]);
    expect(change.after.isConfirmed).toBe(true);
  });

  it("a +1 whose host drops, with the guest on the waiting list: only the host's spot is refilled", () => {
    let entries = yesInOrder(10);
    entries = unwrap(addGuest(entries, { hostEntryId: "p03", newGuestId: "g03", now: at(30), ...open })).entries;
    entries = unwrap(sayYes(entries, { entryId: "late", now: at(31), ...open }));
    expect(ids(splitLine(entries).waiting)).toEqual(["g03", "late"]);

    const { change } = drop(entries, "p03");
    expect(change.events).toEqual([
      { type: "dropped_from_in", entryId: "p03" },
      { type: "moved_up", entryId: "late" },
    ]);
    expect(change.after.waiting).toEqual([]);
  });

  it("removing a guest keeps the host's spot", () => {
    const { entries } = unwrap(addGuest(yesInOrder(3), { hostEntryId: "p01", newGuestId: "g", now: at(20), ...open }));
    const after = unwrap(removeGuest(entries, { hostEntryId: "p01" }));
    expect(ids(splitLine(after).ranked)).toEqual(["p01", "p02", "p03"]);
  });

  it("re-adding a dropped guest reuses their entry and puts them at the end", () => {
    let entries = unwrap(addGuest(yesInOrder(3), { hostEntryId: "p01", newGuestId: "g", now: at(20), ...open })).entries;
    entries = unwrap(removeGuest(entries, { hostEntryId: "p01" }));
    const readded = unwrap(addGuest(entries, { hostEntryId: "p01", newGuestId: "ignored", now: at(25), ...open }));
    expect(readded.guestId).toBe("g");
    expect(ids(splitLine(readded.entries).ranked)).toEqual(["p01", "p02", "p03", "g"]);
  });
});

describe("after the cutoff (30 minutes before tip-off)", () => {
  const cutoff = new Date("2026-11-04T05:59:00Z");
  const afterCutoff = new Date("2026-11-04T06:30:00Z");

  it("blocks a new Yes", () => {
    expect(sayYes(yesInOrder(5), { entryId: "late", now: afterCutoff, rsvpClosesAt: cutoff })).toEqual({
      ok: false,
      error: "rsvp_closed",
    });
  });

  it("blocks adding a +1", () => {
    expect(addGuest(yesInOrder(5), { hostEntryId: "p01", newGuestId: "g", now: afterCutoff, rsvpClosesAt: cutoff })).toEqual({
      ok: false,
      error: "rsvp_closed",
    });
  });

  it("still lets people drop, and the line still moves up", () => {
    const { change } = drop(yesInOrder(11), "p01");
    expect(change.events).toContainEqual({ type: "moved_up", entryId: "p11" });
  });
});

describe("changing the game type re-splits the line", () => {
  it("5 on 5 → 4 on 4 with 9 Yes: confirms the game day; 9th is now waiting", () => {
    const change = diffRosterChange(yesInOrder(9), 10, 8);
    expect(change.before.isConfirmed).toBe(false);
    expect(change.after.isConfirmed).toBe(true);
    expect(change.events).toContainEqual({ type: "became_confirmed" });
    expect(ids(change.after.waiting)).toEqual(["p09"]);
    expect(change.events.some((event) => event.type === "dropped_from_in")).toBe(false);
  });

  it("3 on 3 → 5 on 5 with 8 Yes: waiting players move up and the game day unconfirms", () => {
    const change = diffRosterChange(yesInOrder(8), 6, 10);
    expect(change.events).toContainEqual({ type: "became_unconfirmed" });
    expect(change.events).toContainEqual({ type: "moved_up", entryId: "p07" });
    expect(change.events).toContainEqual({ type: "moved_up", entryId: "p08" });
    expect(change.after.needed).toBe(2);
  });

  it("5 on 5 → 4 on 4 with 12 Yes: 9th and 10th go to waiting, nobody drops", () => {
    const change = diffRosterChange(yesInOrder(12), 10, 8);
    expect(change.events).toContainEqual({ type: "bumped_to_waiting", entryId: "p09" });
    expect(change.events).toContainEqual({ type: "bumped_to_waiting", entryId: "p10" });
    expect(change.events.some((event) => event.type === "dropped_from_in")).toBe(false);
  });
});
