/** Players needed to confirm a 5-on-5 game day (the default game type). */
export const ROSTER_SIZE = 10;

/** With this many present (but fewer than ROSTER_SIZE), admins may run 4 on 4. */
export const REDUCED_ROSTER_MIN = 8;

export const FULL_TEAM_SIZE = 5;
export const REDUCED_TEAM_SIZE = 4;

/**
 * "Most players entered a height" = 7 of 10. Expressed as a ratio so it scales
 * to 4 on 4 (6 of 8). Required count = ceil(players × NUM / DEN).
 */
export const HEIGHT_BALANCE_NUMERATOR = 7;
export const HEIGHT_BALANCE_DENOMINATOR = 10;

/** RSVPs (new Yes votes) close this long before the start time. */
export const RSVP_CLOSES_MINUTES_BEFORE = 30;

/** Game types a game day can be: 3 on 3, 4 on 4, 5 on 5 (players per side). */
export const TEAM_SIZES = [3, 4, 5] as const;
export type GameTeamSize = (typeof TEAM_SIZES)[number];
export const DEFAULT_TEAM_SIZE: GameTeamSize = 5;
/** Smallest game: there's no "run one smaller" below 3 on 3. */
export const MIN_TEAM_SIZE = 3;

/** Highest score a game can record. */
export const MAX_SCORE = 999;

/** "I'm here" opens this long before tip-off (default; pending owner confirmation). */
export const CHECK_IN_OPENS_MINUTES_BEFORE = 120;
/** …and stays open this long after tip-off. */
export const CHECK_IN_CLOSES_HOURS_AFTER = 12;
