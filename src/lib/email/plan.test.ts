import { describe, expect, it } from "vitest";
import { addGuest, diffLine, sayNo, sayYes } from "@/lib/line/rsvp";
import { OPEN_UNTIL, at, unwrap, yesInOrder } from "@/lib/line/test-helpers";
import { planLineEmails } from "./plan";

const yes = (entries: ReturnType<typeof yesInOrder>, entryId: string, minute: number) =>
  unwrap(sayYes(entries, { entryId, now: at(minute), rsvpClosesAt: OPEN_UNTIL }));
const no = (entries: ReturnType<typeof yesInOrder>, entryId: string) => unwrap(sayNo(entries, { entryId }));
const byKind = (plan: ReturnType<typeof planLineEmails>, kind: string) =>
  plan.emails.filter((e) => e.kind === kind).map((e) => e.entryId);

describe("Game Confirmed", () => {
  it("goes to everyone in the first 10 when the 10th says Yes", () => {
    const nine = yesInOrder(9);
    const plan = planLineEmails({ change: diffLine(nine, yes(nine, "p10", 50)), confirmedEmailAlreadySent: false, version: 4 });
    expect(byKind(plan, "confirmed")).toEqual(["p01", "p02", "p03", "p04", "p05", "p06", "p07", "p08", "p09", "p10"]);
    expect(plan.emails.every((e) => e.dedupeKey === "first")).toBe(true);
    expect(plan.marksConfirmedSent).toBe(true);
  });

  it("is not sent again if the game drops below 10 and comes back", () => {
    const nine = no(yesInOrder(10), "p10");
    const plan = planLineEmails({ change: diffLine(nine, yes(nine, "p11", 60)), confirmedEmailAlreadySent: true, version: 9 });
    expect(plan.emails).toEqual([]);
    expect(plan.marksConfirmedSent).toBe(false);
  });

  it("the 11th Yes sends nothing", () => {
    const ten = yesInOrder(10);
    expect(planLineEmails({ change: diffLine(ten, yes(ten, "p11", 60)), confirmedEmailAlreadySent: true, version: 5 }).emails).toEqual([]);
  });

  it("a +1 who makes the 10th confirms it too (the guest is filtered out later: no email)", () => {
    const nine = yesInOrder(9);
    const { entries } = unwrap(addGuest(nine, { hostEntryId: "p01", newGuestId: "g1", now: at(50), rsvpClosesAt: OPEN_UNTIL }));
    expect(byKind(planLineEmails({ change: diffLine(nine, entries), confirmedEmailAlreadySent: false, version: 2 }), "confirmed")).toContain("g1");
  });
});

describe("Spot Opened and You're In", () => {
  it("someone in the first 10 drops with people waiting: the others get Spot Opened, #11 gets You're In", () => {
    const twelve = yesInOrder(12);
    const plan = planLineEmails({ change: diffLine(twelve, no(twelve, "p03")), confirmedEmailAlreadySent: true, version: 7 });
    expect(byKind(plan, "someone_dropped")).toEqual(["p01", "p02", "p04", "p05", "p06", "p07", "p08", "p09", "p10"]);
    expect(byKind(plan, "youre_in")).toEqual(["p11"]);
    expect(plan.emails.every((e) => e.dedupeKey === "v7")).toBe(true);
    expect(plan.droppedEntryIds).toEqual(["p03"]);
    expect(plan.movedUpEntryIds).toEqual(["p11"]);
  });

  it("someone in the first 10 drops with nobody waiting: Spot Opened only (now 9 of 10)", () => {
    const ten = yesInOrder(10);
    const plan = planLineEmails({ change: diffLine(ten, no(ten, "p10")), confirmedEmailAlreadySent: true, version: 3 });
    expect(byKind(plan, "someone_dropped")).toHaveLength(9);
    expect(byKind(plan, "youre_in")).toEqual([]);
  });

  it("a drop before the game was confirmed sends nothing", () => {
    const nine = yesInOrder(9);
    expect(planLineEmails({ change: diffLine(nine, no(nine, "p01")), confirmedEmailAlreadySent: false, version: 3 }).emails).toEqual([]);
  });

  it("someone on the waiting list dropping sends nothing", () => {
    const twelve = yesInOrder(12);
    expect(planLineEmails({ change: diffLine(twelve, no(twelve, "p12")), confirmedEmailAlreadySent: true, version: 3 }).emails).toEqual([]);
  });

  it("a host and their +1 dropping together: one Spot Opened each, two You're In", () => {
    let entries = yesInOrder(9);
    entries = unwrap(addGuest(entries, { hostEntryId: "p09", newGuestId: "g9", now: at(20), rsvpClosesAt: OPEN_UNTIL })).entries;
    entries = [...entries, ...yesInOrder(2, 30).map((e) => ({ ...e, id: `w${e.id}` }))];
    const plan = planLineEmails({ change: diffLine(entries, no(entries, "p09")), confirmedEmailAlreadySent: true, version: 8 });
    expect(byKind(plan, "someone_dropped")).toHaveLength(8);
    expect(byKind(plan, "youre_in")).toEqual(["wp01", "wp02"]);
    expect(plan.droppedEntryIds).toEqual(["p09", "g9"]);
  });
});
