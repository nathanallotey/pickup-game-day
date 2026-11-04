/**
 * Email queuing against the real schema: which emails get queued, and that
 * each is queued once, even when two phones tap at the same moment.
 * (Sending is separate; these rows are what the sender picks up.)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedGameDay, startTestDatabase, type TestDatabase } from "@/test/test-database";

let database: TestDatabase;
let rsvp: typeof import("./rsvp");

beforeAll(async () => {
  database = await startTestDatabase();
  rsvp = await import("./rsvp");
}, 30_000);

afterAll(async () => {
  await database?.stop();
});

async function playerId(n: number) {
  const { rows } = await database.db.query<{ id: string }>(`select id from players where first_name = $1`, [`P${n}`]);
  return rows[0].id;
}
async function giveEmails(...ns: number[]) {
  for (const n of ns) await database.db.query(`update players set email = $1 where first_name = $2`, [`p${n}@example.com`, `P${n}`]);
}
async function queued(code: string) {
  const { rows } = await database.db.query<{ kind: string; name: string; dedupe_key: string }>(
    `select el.kind, p.first_name as name, el.dedupe_key from email_log el
     join players p on p.id = el.player_id join game_days gd on gd.id = el.game_day_id
     where gd.code = $1 order by el.kind, p.first_name`,
    [code],
  );
  return rows;
}
const respond = async (code: string, n: number, response: "yes" | "no") =>
  rsvp.respond({ code, playerId: await playerId(n), response, now: new Date() });
const count = (rows: { kind: string }[], kind: string) => rows.filter((r) => r.kind === kind).length;

describe("queuing emails", () => {
  it("two phones say Yes for the 10th spot at the same moment: Game Confirmed is queued once", async () => {
    const code = "20261220-MDYMCA";
    await seedGameDay(database.db, code, 11, 0);
    await giveEmails(...Array.from({ length: 11 }, (_, i) => i + 1));
    // Back to 8 Yes, then P9 and P10 tap at once.
    for (const n of [9, 10, 11]) await database.db.query(`update line_entries set response = 'no' where player_id = $1`, [await playerId(n)]);
    const [a, b] = await Promise.all([respond(code, 9, "yes"), respond(code, 10, "yes")]);
    expect(a.ok && b.ok).toBe(true);
    const ids = [...(a.ok ? a.value.queuedEmailIds : []), ...(b.ok ? b.value.queuedEmailIds : [])];
    expect(ids).toHaveLength(10); // only the tap that made it 10 queued anything

    const rows = await queued(code);
    expect(count(rows, "confirmed")).toBe(10);

    // Tapping Yes again changes nothing and queues nothing.
    const again = await respond(code, 10, "yes");
    expect(again.ok && again.value.queuedEmailIds).toEqual([]);
  });

  it("a drop with someone waiting: Spot Opened to the others in, You're In to whoever moved up", async () => {
    const code = "20261221-MDYMCA";
    await seedGameDay(database.db, code, 12, 0);
    await giveEmails(...Array.from({ length: 12 }, (_, i) => i + 1));
    await database.db.query(`update game_days set confirmed_email_sent_at = now(), is_confirmed = true where code = $1`, [code]);

    const result = await respond(code, 3, "no");
    expect(result.ok && result.value.queuedEmailIds).toHaveLength(10);
    const rows = await queued(code);
    expect(count(rows, "someone_dropped")).toBe(9);
    expect(rows.filter((r) => r.kind === "youre_in").map((r) => r.name)).toEqual(["P11"]);
    expect(rows.find((r) => r.name === "P3")).toBeUndefined();
  });

  it("dropping below 10 and getting back to 10 does not resend Game Confirmed", async () => {
    const code = "20261222-MDYMCA";
    await seedGameDay(database.db, code, 10, 0);
    await giveEmails(...Array.from({ length: 11 }, (_, i) => i + 1));
    for (const n of [10]) await database.db.query(`update line_entries set response = 'no' where player_id = $1`, [await playerId(n)]);
    await respond(code, 10, "yes"); // 10th: confirmed emails
    await respond(code, 10, "no"); // drop: Spot Opened (9 of 10)
    await respond(code, 10, "yes"); // back to 10
    const rows = await queued(code);
    expect(count(rows, "confirmed")).toBe(10);
    expect(count(rows, "someone_dropped")).toBe(9);
  });

  it("only players who gave an email; +1 guests never", async () => {
    const code = "20261223-MDYMCA";
    await seedGameDay(database.db, code, 9, 0);
    await database.db.query(`update players set email = null`);
    await giveEmails(1, 2);
    const host = await playerId(1);
    const result = await rsvp.bringGuest({ code, playerId: host, firstName: "Jordan", lastName: "Bell", now: new Date() });
    expect(result.ok).toBe(true);
    const rows = await queued(code);
    expect(rows.map((r) => r.name).sort()).toEqual(["P1", "P2"]);
  });
});
