## Product spec

These are the rules the app enforces. The same text goes into Claude Code as the project spec in Phase 1.

**Game days**

*   An admin (Nathan plus up to a few co-admins) creates a game day with a date, start time, location, and game type: 3 on 3 (needs 6 to confirm), 4 on 4 (needs 8), or 5 on 5 (needs 10). Admins can change the game type later. Admins and the player who created a game day can delete it for good (after a confirm step); its line, games and scores go with it, nobody is emailed, and the link stops working.
*   The creator picks whether the game day is private (only people with the link) or public. Public game days are also listed on the Active Game Days page (`/active-gamedays`) while RSVPs are open. Default location: M.D. Anderson YMCA, 705 Cavalcade St, Houston, TX 77009.
*   Each game day gets a code in the format `YYYYMMDD-LOCATIONCODE`, for example `20261104-MDYMCA`. Admins type the location code when they add a location.
*   If more than one game day is at the same location on the same date, codes get a two-digit number: `20261103-MDYMCA-01`, `20261103-MDYMCA-02`.
*   While creating a game day, the admin can mark it as recurring by picking any weekdays (Mon through Sun) and a number of weeks. The app creates each of those game days up front.
*   A setting lets admins later allow any player to create game days. It is off at launch. Players who create game days must log in with the email they registered with (emailed magic link). That email identifies them.
*   All times are Houston time (America/Chicago).

**Signing up**

*   Players enter first name, last name, a US phone number, and an optional email. Height, weight, and age are optional. With age, players can optionally enter their birth month and year.
*   Returning players are recognized by phone number or email, and the device remembers them so they only tap Yes or No next time.
*   A player can bring one +1 and must enter the guest's first and last name. The guest goes to the end of the line at the moment they are added. If the guest is added during sign-up, that puts them directly after the player who brought them.
*   RSVPs close 30 minutes before the start time, so same-day RSVPs are fine.
*   There is no player cap.

**The line (before game day)**

*   Everyone who says Yes is ranked by when they said Yes. First come, first priority.
*   The page shows a live count, such as "7 of 10. Need 3 more to confirm." It updates on every open phone without refreshing. (The numbers below are for 5 on 5; 3 on 3 uses 6 and 4 on 4 uses 8.)
*   When the 10th person says Yes, the game day becomes Confirmed and tentative teams are shown.
*   Players 11 and up are listed as Waiting, in order.
*   A player can switch Yes to No at any time. If they were in the first 10, the next person waiting moves up automatically.
*   If someone drops after the game day is Confirmed and nobody is waiting to move up, the game day goes back to Not confirmed. It needs 10 or more Yes to be Confirmed again.
*   The RSVP line is tentative. The actual playing order is set by who arrives at the gym first.

**Arrival and attendance (game day)**

*   Players tap "I'm here" when they arrive at the gym. The app records the time. Arrival order sets the playing order.
*   Admins (and the game day's creator) confirm whether each player who said Yes actually showed up.
*   Admins and the creator can add people by hand at any time, before or on the day, even after the cutoff: a registered player or a new person by name. They go to the end of the RSVP line like a new Yes. Their check-in stays pending ("Not here yet") until they tap I'm here or are marked here, unless the person adding them ticks "They're here now".
*   Someone who shows up without an RSVP can be added to the game day by an admin, even after the cutoff.

**Teams**

*   Games are the game day's type (3, 4 or 5 on a side) and need twice that many here. With fewer here but enough for one size smaller (8 or 9 for 5 on 5, 6 or 7 for 4 on 4), admins can choose to run the smaller game. 3 on 3 has no smaller game.
*   First game: the first 10 (or 8) arrivals play. If most of them entered a height, teams are balanced by height. Otherwise teams are random. Players without a height count as average height.
*   Height and weight are shown on the roster to everyone. Age is stored but not shown.
*   During a game, an admin (or the player who created the game day) can keep score; every phone shows it.
*   After each game, an admin (or the creator) taps the winning team. Winners stay on. There is no limit on how many games in a row a team can win.
*   The next 5 (or 4) in the waiting line play the winners. If not enough players are waiting, those players go in and the rest of the spots are filled at random from the losing team.
*   Losing players who don't get pulled back in go to the end of the waiting line in random order.
*   The app shows who is up next. Final sorting happens on the court.

**Email notices** (only to players who gave an email)

*   Game confirmed: sent to everyone in when the 10th person says Yes.
*   Someone dropped: sent to confirmed players when someone in the first 10 backs out, and a "you're in" email to the person who moved up.
*   Text messages come later.

## Decisions

| Topic | Decision |
| ----- | -------- |
| Where a +1 lands in line | End of the line at the moment they're added. One guest per player |
| "Most players entered height" | 7 or more of the first 10 |
| How height balancing works | Sort tallest to shortest, then snake draft (A, B, B, A, A, B...). Missing heights count as the group's average |
| After the cutoff (30 minutes before start) | New Yes votes are blocked. Dropping out is still allowed and still moves the line up. Admins and the creator can still add players |
| Fewer than 10 | Page shows "Not confirmed". No email sent. With 8 or 9 present, admins can choose 4 on 4 |
| Identity check | None for RSVPs. Phone or email is trusted without a code |
| Login | Admins, and players creating game days, sign in with an emailed magic link. Players never need to log in to RSVP |
| Sending email | Resend with the verified domain `hoops.digitalblvd.co` |
