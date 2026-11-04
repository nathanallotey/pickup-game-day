/** One person's spot on a game day's RSVP line (a registered player or a +1 guest). */
export type LineEntry = {
  id: string;
  /** Set for a +1 guest: the entry of the player who brought them. */
  hostEntryId: string | null;
  response: "yes" | "no";
  /** When they (last) said Yes. Null while the response is No. */
  lineKey: Date | null;
};

/** Returns a float in [0, 1). Inject `Math.random` in production, a seeded one in tests. */
export type Rng = () => number;

export type Result<T, E extends string> = { ok: true; value: T } | { ok: false; error: E };
