/** Players needed to confirm a game day and to run 5 on 5. */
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

/** RSVPs close at this Houston wall-clock time on the day before the game. */
export const RSVP_CUTOFF_HOUR = 23;
export const RSVP_CUTOFF_MINUTE = 59;

/** "I'm here" opens this long before tip-off (default; pending owner confirmation). */
export const CHECK_IN_OPENS_MINUTES_BEFORE = 120;
/** …and stays open this long after tip-off. */
export const CHECK_IN_CLOSES_HOURS_AFTER = 12;
