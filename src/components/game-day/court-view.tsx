import type { PublicCourt, PublicGame, PublicTeamPlayer } from "@/lib/game-day/public-state";
import { formatGameTime } from "@/lib/time";
import { gameTypeLabel } from "@/lib/line/game-size";
import { formatScore } from "@/lib/line/score";
import { formatHeight } from "./format";

const card = "rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900";

function TeamColumn({
  label,
  players,
  highlight,
  won,
  score,
}: {
  label: string;
  players: readonly PublicTeamPlayer[];
  highlight: ReadonlySet<string>;
  won?: boolean;
  score?: number | null;
}) {
  return (
    <div className={`${card} min-w-0 overflow-hidden`}>
      <p className={`flex items-center justify-between px-3 py-2 text-sm font-bold ${won ? "bg-emerald-600 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>
        <span>
          {label}
          {won ? (
            <span className="ml-1" aria-label="won">
              🏆
            </span>
          ) : null}
        </span>
        {score !== null && score !== undefined ? <span className="text-lg tabular-nums">{score}</span> : null}
      </p>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {players.map((player) => (
          <li
            key={player.entryId}
            className={`flex min-h-11 items-center justify-between gap-2 px-3 py-1.5 ${highlight.has(player.entryId) ? "bg-orange-50 dark:bg-orange-950/40" : ""}`}
          >
            <span className="truncate text-[15px] font-medium">{player.name}</span>
            <span className="shrink-0 text-sm tabular-nums text-zinc-500">{formatHeight(player.heightIn) ?? "–"}</span>
          </li>
        ))}
        {players.length === 0 ? <li className="px-3 py-2 text-sm text-zinc-500">Nobody</li> : null}
      </ul>
    </div>
  );
}

export function Matchup({ game, highlight }: { game: PublicGame; highlight: ReadonlySet<string> }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <TeamColumn label="Team A" players={game.teamA} highlight={highlight} won={game.winner === "A"} score={game.scoreA} />
      <TeamColumn label="Team B" players={game.teamB} highlight={highlight} won={game.winner === "B"} score={game.scoreB} />
    </div>
  );
}

function PlayerList({ players, highlight, start }: { players: readonly PublicTeamPlayer[]; highlight: ReadonlySet<string>; start: number }) {
  return (
    <ol className={`${card} divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-800`}>
      {players.map((player, index) => (
        <li
          key={player.entryId}
          className={`flex min-h-12 items-center gap-3 px-3 py-2 ${highlight.has(player.entryId) ? "bg-orange-50 dark:bg-orange-950/40" : ""}`}
        >
          <span className="w-6 shrink-0 text-right text-sm font-semibold tabular-nums text-zinc-400">{start + index}</span>
          <span className="min-w-0 flex-1 truncate font-medium">{player.name}</span>
          <span className="shrink-0 text-sm tabular-nums text-zinc-500">{formatHeight(player.heightIn) ?? ""}</span>
        </li>
      ))}
    </ol>
  );
}

export function GameHistory({ history, highlight }: { history: readonly PublicGame[]; highlight: ReadonlySet<string> }) {
  if (history.length === 0) return null;
  return (
    <details className="group flex flex-col gap-2">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-1 text-lg font-bold">
        Games today ({history.length})
        <span className="text-sm font-medium text-orange-600 group-open:hidden">Show</span>
        <span className="hidden text-sm font-medium text-orange-600 group-open:inline">Hide</span>
      </summary>
      <ol className="flex flex-col gap-3">
        {history.map((game) => (
          <li key={game.number} className="flex flex-col gap-2">
            <p className="px-1 text-sm font-semibold text-zinc-600 dark:text-zinc-400">
              Game {game.number} · Team {game.winner} won{formatScore(game) ? ` ${formatScore(game)}` : ""}
            </p>
            <Matchup game={game} highlight={highlight} />
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Teams (tentative or on court), Up Next, the rest of the line, and today's results. */
export function CourtView({ court, highlight }: { court: PublicCourt; highlight: ReadonlySet<string> }) {
  const { current, phase, upNext, restOfLine, history, teamSize, source, here, checkIn } = court;
  // teamSize is one smaller only while that's running (4 on 4 in a 5-on-5 game day), so this reads "of 8" then.
  const gameOneSize = teamSize * 2;
  return (
    <>
      {phase === "before" && source === "arrivals" && !current ? (
        <section className="flex flex-col gap-2" aria-labelledby="here-heading">
          <div className="px-1">
            <h2 id="here-heading" className="text-lg font-bold">
              Here · {here.length} of {gameOneSize}
            </h2>
            <p className="text-sm text-zinc-500">
              {checkIn.open
                ? `Game 1 is the first ${gameOneSize} to check in. Tap I'm here when you get to the gym.`
                : `Game 1 is the first ${gameOneSize} to check in.`}
              {court.canOfferFourOnFour && !court.allowFourOnFour && court.reducedTeamSize !== null
                ? ` With ${court.reducedTeamSize * 2} or more here, admins can run ${gameTypeLabel(court.reducedTeamSize)}.`
                : ""}
            </p>
          </div>
          {here.length > 0 ? (
            <ol className={`${card} divide-y divide-zinc-200 overflow-hidden dark:divide-zinc-800`}>
              {here.map((player, index) => (
                <li
                  key={player.entryId}
                  className={`flex min-h-12 items-center gap-3 px-3 py-2 ${highlight.has(player.entryId) ? "bg-orange-50 dark:bg-orange-950/40" : ""}`}
                >
                  <span className="w-6 shrink-0 text-right text-sm font-semibold tabular-nums text-zinc-400">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{player.name}</span>
                  <span className="shrink-0 text-sm tabular-nums text-zinc-500">{formatGameTime(player.arrivedAt)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="px-1 text-zinc-500">Nobody&apos;s checked in yet.</p>
          )}
        </section>
      ) : null}

      {current ? (
        <section className="flex flex-col gap-2" aria-labelledby="teams-heading">
          <div className="px-1">
            <h2 id="teams-heading" className="text-lg font-bold">
              {current.tentative ? "Game 1 teams" : `On court · Game ${current.number}`}
              {(court.currentTeamSize ?? teamSize) !== court.gameTeamSize ? (
                <span className="ml-2 text-base font-semibold text-orange-600">{gameTypeLabel(court.currentTeamSize ?? teamSize)}</span>
              ) : null}
            </h2>
            <p className="text-sm text-zinc-500">
              {current.tentative
                ? `${source === "arrivals" ? `The first ${gameOneSize} to check in. ` : `Preview from RSVPs: game 1 is the first ${gameOneSize} to check in. `}${current.mode === "height" ? "Balanced by height." : "Picked at random."} Final sorting happens on the court.`
                : current.setByAdmin
                  ? "Teams set by an admin. Winners stay on."
                  : "Winners stay on."}
            </p>
          </div>
          <Matchup game={current} highlight={highlight} />
        </section>
      ) : null}

      {/* Before anyone's here, the RSVP waiting list below already shows who's next. */}
      {phase === "playing" || (source === "arrivals" && current) ? (
        <section className="flex flex-col gap-2" aria-labelledby="up-next-heading">
          <h2 id="up-next-heading" className="px-1 text-lg font-bold">
            Up next
          </h2>
          {upNext.length > 0 ? (
            <PlayerList players={upNext} highlight={highlight} start={1} />
          ) : (
            <p className="px-1 text-zinc-500">Nobody waiting. The losing team runs it back.</p>
          )}
          {upNext.length > 0 && upNext.length < teamSize ? (
            <p className="px-1 text-sm text-zinc-500">
              {teamSize - upNext.length} more from the losing team will fill in, picked at random.
            </p>
          ) : null}
        </section>
      ) : null}

      {phase === "playing" && restOfLine.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="line-heading">
          <h2 id="line-heading" className="px-1 text-lg font-bold">
            Then
          </h2>
          <PlayerList players={restOfLine} highlight={highlight} start={upNext.length + 1} />
        </section>
      ) : null}

      <GameHistory history={history} highlight={highlight} />
    </>
  );
}
