import { describe, expect, it } from "vitest";
import { renderEmail, type EmailGameDay } from "./templates";

const gameDay: EmailGameDay = {
  startsAt: "2026-11-05T00:30:00.000Z", // Wed Nov 4, 6:30 PM Houston
  locationName: "M.D. Anderson YMCA",
  locationAddress: "705 Cavalcade St, Houston, TX 77009",
  mapsUrl: "https://www.google.com/maps/search/?api=1&query=M.D.%20Anderson%20YMCA",
  link: "https://hoops.example/g/20261104-MDYMCA",
};

describe("every email", () => {
  it.each(["confirmed", "someone_dropped", "youre_in"] as const)("%s has the date, time, location and game link", (kind) => {
    const email = renderEmail(kind, { firstName: "Marcus", gameDay, details: { droppedNames: ["Andre C."], count: 10, rosterSize: 10 } });
    for (const part of [email.text, email.html]) {
      expect(part).toContain("Wednesday, Nov 4");
      expect(part).toContain("6:30 PM");
      expect(part).toContain("M.D. Anderson YMCA");
      expect(part).toContain("705 Cavalcade St, Houston, TX 77009");
      expect(part).toContain(gameDay.link);
    }
    expect(email.subject).toContain("Wed Nov 4, 6:30 PM");
  });
});

describe("content", () => {
  it("Game Confirmed", () => {
    const email = renderEmail("confirmed", { firstName: "Marcus", gameDay });
    expect(email.subject).toBe("Game on: Wed Nov 4, 6:30 PM");
    expect(email.text).toContain("Hi Marcus, the game is confirmed and you're in.");
  });

  it("Spot Opened names who dropped and who moved up", () => {
    const email = renderEmail("someone_dropped", {
      firstName: "Marcus",
      gameDay,
      details: { droppedNames: ["Andre C."], movedUpNames: ["Luis H."], count: 11, rosterSize: 10 },
    });
    expect(email.subject).toBe("Spot opened: Wed Nov 4, 6:30 PM");
    expect(email.text).toContain("Andre C. dropped out. You're still in.");
    expect(email.text).toContain("Luis H. moved up from the waiting list");
  });

  it("Spot Opened with nobody waiting says how many are needed", () => {
    const email = renderEmail("someone_dropped", {
      firstName: "Marcus",
      gameDay,
      details: { droppedNames: ["Andre C.", "Jordan B."], movedUpNames: [], count: 8, rosterSize: 10 },
    });
    expect(email.text).toContain("Andre C. and Jordan B. dropped out.");
    expect(email.text).toContain("we're at 8 of 10. Need 2 more");
  });

  it("You're In", () => {
    const email = renderEmail("youre_in", { firstName: "Luis", gameDay });
    expect(email.subject).toBe("You're in: Wed Nov 4, 6:30 PM");
    expect(email.text).toContain("you moved up from the waiting list");
  });

  it("escapes names in HTML", () => {
    const email = renderEmail("confirmed", { firstName: "<script>x</script>", gameDay });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
  });
});
