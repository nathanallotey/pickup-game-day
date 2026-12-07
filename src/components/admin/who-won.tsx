"use client";

import { useState, useTransition } from "react";
import { recordWinnerAction, setFourOnFourAction, undoResultAction, type LineActionResult } from "@/app/admin/actions";
import { GameHistory, Matchup } from "@/components/game-day/court-view";
import { formatHeight } from "@/components/game-day/format";
import { gameTypeLabel } from "@/lib/line/game-size";
import { formatScore, scoreLeader } from "@/lib/line/score";
import type { AdminGameDay } from "@/lib/game-day/admin-load";
import { ScoreKeeper } from "./score-keeper";
import { TeamEditor } from "./team-editor";

const none = new Set<string>();

type WhoWonProps = {
  gameDay: AdminGameDay;
  onResult: (result: LineActionResult) => void;
  onUndo: (result: LineActionResult, undone: { number: number; winner: "A" | "B" | null }) => void;
  onTeamsSaved: (result: LineActionResult, gameNumber: number) => void;
  /** A score was saved (or failed, e.g. the game moved on): take the latest state. */
  onScoreSaved: (result: LineActionResult) => void;
};

/** After each game, an admin taps the winner. Shows who's on now and who's up next. */
export function WhoWon({ gameDay, onResult, onUndo, onTeamsSaved, onScoreSaved }: WhoWonProps) {
  const [confirming, setConfirming] = useState<"A" | "B" | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmingUndo, setConfirmingUndo] = useState(false);
  const [scoreBusy, setScoreBusy] = useState(false);
  const [pending, startTransition] = useTransition();
  const { court } = gameDay;
  const game = court.current;
  const hereCount = court.here.length;

  // Running one size smaller (4 on 4 in a 5-on-5 game day) while not enough are here for full size.
  const full = court.gameTeamSize;
  const smaller = court.reducedTeamSize;
  const fullLabel = gameTypeLabel(full);
  const smallerLabel = smaller === null ? "" : gameTypeLabel(smaller);
  const fourOnFourControl =
    smaller !== null && (court.canOfferFourOnFour || court.allowFourOnFour) ? (
      <div className="flex flex-col gap-2 rounded-2xl bg-zinc-100 p-3 dark:bg-zinc-800">
        <p className="text-sm">
          {court.allowFourOnFour
            ? hereCount >= gameDay.line.rosterSize
              ? `${smallerLabel} is allowed, but ${hereCount} are here, so games are ${fullLabel}.`
              : `Running ${smallerLabel} with ${hereCount} here. Games go back to ${fullLabel} once ${gameDay.line.rosterSize} are here.`
            : `${hereCount} here. Run ${smallerLabel} until ${gameDay.line.rosterSize} are here?`}
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() => startTransition(async () => onResult(await setFourOnFourAction(gameDay.code, !court.allowFourOnFour)))}
          className={`h-12 rounded-2xl font-semibold disabled:opacity-60 ${
            court.allowFourOnFour ? "border-2 border-zinc-300 dark:border-zinc-600" : "bg-orange-600 text-white"
          }`}
        >
          {court.allowFourOnFour ? `Stop ${smallerLabel}` : `Run ${smallerLabel}`}
        </button>
      </div>
    ) : null;

  const editor = (
    <TeamEditor
      gameDay={gameDay}
      onCancel={() => setEditing(false)}
      onSaved={(result, gameNumber) => {
        if (result.ok) setEditing(false);
        onTeamsSaved(result, gameNumber);
      }}
    />
  );

  if (!game) {
    if (editing) {
      return (
        <section className="flex flex-col gap-3 rounded-3xl border-2 border-orange-600 p-3" aria-labelledby="who-won-heading">
          <h2 id="who-won-heading" className="px-1 text-xl font-bold">
            Set game 1 teams
          </h2>
          {editor}
        </section>
      );
    }
    const canSetByHand = court.source === "arrivals" && court.here.length >= 2;
    return (
      <section className="flex flex-col gap-3 rounded-3xl border border-dashed border-zinc-300 p-4 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        {fourOnFourControl}
        {court.source === "arrivals"
          ? `Game 1 is the first ${gameDay.line.rosterSize} to check in: ${court.here.length} here so far. Teams and Who Won? appear at ${gameDay.line.rosterSize}.`
          : `Teams and the Who Won? button appear once ${gameDay.line.rosterSize} are in.`}
        {canSetByHand ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="h-12 rounded-2xl border-2 border-orange-600 font-semibold text-orange-700 dark:text-orange-400"
          >
            Set teams by hand
          </button>
        ) : null}
      </section>
    );
  }

  // Before anyone's here the teams are only an RSVP preview: results start from real arrivals.
  const canRecord = court.phase === "playing" || court.source === "arrivals";

  function record(winner: "A" | "B") {
    setConfirming(null);
    startTransition(async () => onResult(await recordWinnerAction(gameDay.code, game!.number, winner)));
  }

  // Only the most recent result can be undone: the game right before the one on court.
  const lastResult = court.phase === "playing" ? court.history[0] : undefined;
  function undo() {
    if (!lastResult) return;
    setConfirmingUndo(false);
    const undone = { number: lastResult.number, winner: lastResult.winner };
    startTransition(async () => onUndo(await undoResultAction(gameDay.code, lastResult.number), undone));
  }

  if (editing) {
    return (
      <section className="flex flex-col gap-3 rounded-3xl border-2 border-orange-600 p-3" aria-labelledby="who-won-heading">
        <h2 id="who-won-heading" className="px-1 text-xl font-bold">
          Edit teams · Game {game.number}
        </h2>
        {editor}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-3xl border-2 border-orange-600 p-3" aria-labelledby="who-won-heading">
      <div className="px-1">
        <h2 id="who-won-heading" className="text-xl font-bold">
          Game {game.number}: who won?
          <span className="ml-2 text-base font-semibold text-orange-600">{gameTypeLabel(court.currentTeamSize ?? court.teamSize)}</span>
        </h2>
        <p className="text-sm text-zinc-500">
          {!canRecord
            ? `Preview from RSVPs. Who Won? unlocks once ${gameDay.line.rosterSize} have checked in; game 1 is the first ${gameDay.line.rosterSize} to arrive.`
            : game.tentative
              ? "Game 1 is saved with these teams when you tap the winner."
              : game.setByAdmin
                ? "Teams set by an admin. Winners stay on."
                : "Winners stay on. The next team comes up."}
        </p>
      </div>
      <Matchup game={game} highlight={none} />
      {canRecord && !confirming ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => setEditing(true)}
          className="h-12 rounded-2xl border-2 border-zinc-300 font-semibold active:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:active:bg-zinc-800"
        >
          Edit teams
        </button>
      ) : null}
      {canRecord && !confirming ? (
        <ScoreKeeper
          key={game.number}
          code={gameDay.code}
          gameNumber={game.number}
          scoreA={game.scoreA}
          scoreB={game.scoreB}
          onBusyChange={setScoreBusy}
          onSaved={(result) => {
            if (!result.ok) setScoreBusy(false);
            onScoreSaved(result);
          }}
        />
      ) : null}
      {court.phase === "playing" && court.currentTeamSize !== null && court.teamSize !== court.currentTeamSize ? (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/50 dark:text-amber-100">
          {hereCount} here now: the next game is {court.teamSize} on {court.teamSize}.
          {court.teamSize < court.currentTeamSize ? " A random winner sits out at the front of the line." : " The winners add one player from the front of the line."}
        </p>
      ) : null}
      {fourOnFourControl}

      {!canRecord ? null : confirming ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-zinc-100 p-3 dark:bg-zinc-800" role="group" aria-label="Confirm winner">
          <p className="font-semibold">Team {confirming} won game {game.number}?</p>
          {formatScore(game) ? (
            <p className="text-sm">
              Final score: Team A {game.scoreA}, Team B {game.scoreB}
            </p>
          ) : null}
          {scoreLeader(game) !== null && scoreLeader(game) !== confirming ? (
            <p className="text-sm text-amber-800 dark:text-amber-200">The score has Team {scoreLeader(game)} ahead. Check before you save.</p>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => record(confirming)}
              className="h-14 rounded-2xl bg-emerald-600 text-lg font-semibold text-white disabled:opacity-60"
            >
              {pending ? "Saving…" : `Yes, Team ${confirming}`}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(null)}
              className="h-14 rounded-2xl border-2 border-zinc-300 text-lg font-semibold dark:border-zinc-600"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {(["A", "B"] as const).map((side) => (
            <button
              key={side}
              type="button"
              disabled={pending || scoreBusy}
              onClick={() => setConfirming(side)}
              className="h-14 rounded-2xl bg-orange-600 text-lg font-semibold text-white active:bg-orange-700 disabled:opacity-60"
            >
              Team {side} won
            </button>
          ))}
        </div>
      )}

      {lastResult ? (
        confirmingUndo ? (
          <div className="flex flex-col gap-2 rounded-2xl bg-amber-50 p-3 text-amber-950 dark:bg-amber-950/50 dark:text-amber-100" role="group" aria-label="Confirm undo">
            <p className="font-semibold">
              Undo “Game {lastResult.number}: Team {lastResult.winner} won”?
            </p>
            <p className="text-sm">
              {`Game ${lastResult.number} goes back to how it was before the tap, and so does the line.`}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={undo}
                className="h-12 rounded-2xl bg-amber-600 font-semibold text-white disabled:opacity-60"
              >
                {pending ? "Undoing…" : "Yes, undo"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirmingUndo(false)}
                className="h-12 rounded-2xl border-2 border-amber-300 font-semibold dark:border-amber-700"
              >
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={pending || confirming !== null}
            onClick={() => setConfirmingUndo(true)}
            className="h-11 self-start px-1 text-sm font-semibold text-amber-700 underline-offset-2 hover:underline disabled:opacity-50 dark:text-amber-400"
          >
            ↶ Undo “Game {lastResult.number}: Team {lastResult.winner} won”
          </button>
        )
      ) : null}

      <div className="flex flex-col gap-1 px-1">
        <h3 className="font-bold">Up next</h3>
        {court.upNext.length > 0 ? (
          <ol className="text-zinc-700 dark:text-zinc-300">
            {court.upNext.map((player, index) => (
              <li key={player.entryId} className="flex justify-between gap-2 py-0.5">
                <span className="truncate">
                  {index + 1}. {player.name}
                </span>
                <span className="shrink-0 text-sm tabular-nums text-zinc-500">{formatHeight(player.heightIn) ?? ""}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-zinc-500">Nobody waiting. The losers run it back.</p>
        )}
        {court.upNext.length > 0 && court.upNext.length < court.teamSize ? (
          <p className="text-sm text-zinc-500">
            {court.teamSize - court.upNext.length} from the losing team fill in at random.
          </p>
        ) : null}
      </div>

      <GameHistory history={court.history} highlight={none} />
    </section>
  );
}
