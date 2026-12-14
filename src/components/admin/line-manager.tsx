"use client";

import { useState, useTransition } from "react";
import { removeEntryAction, restoreEntryAction, setAttendanceAction, type LineActionResult } from "@/app/admin/actions";
import type { AdminEntry } from "@/lib/game-day/admin-view";
import type { AdminGameDay } from "@/lib/game-day/admin-load";
import { formatGameTime } from "@/lib/time";
import { DeleteGameDay } from "./delete-game-day";
import { GameDaySettings } from "./game-day-settings";
import { WalkInForm } from "./walk-in-form";
import { WhoWon } from "./who-won";

/**
 * The manage page. Admins get everything. The player who created the game day
 * ("creator") runs the court only: Who Won?, score, teams; no line fixes,
 * attendance, walk-ins or game day settings.
 */
export function LineManager({ initial, role = "admin" }: { initial: AdminGameDay; role?: "admin" | "creator" }) {
  const [gameDay, setGameDay] = useState(initial);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const { line } = gameDay;

  function run(action: () => Promise<LineActionResult>, success: string) {
    setConfirming(null);
    startTransition(async () => {
      const result = await action();
      if (result.gameDay) setGameDay(result.gameDay);
      setMessage(result.ok ? { tone: "info", text: success } : { tone: "error", text: result.error });
    });
  }

  const row = (entry: AdminEntry) => (
    <li key={entry.entryId} className="flex min-h-16 items-center gap-3 px-3 py-2">
      <span className="w-6 shrink-0 text-right text-sm font-semibold tabular-nums text-zinc-400">{entry.position ?? "–"}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate font-medium">
          {entry.name}
          {entry.isWalkIn ? <span className="ml-2 text-xs font-semibold uppercase text-zinc-500">Walk-in</span> : null}
        </p>
        {entry.isGuest ? <p className="truncate text-sm text-zinc-500">+1 with {entry.broughtBy}</p> : null}
        {entry.status !== "out" ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {entry.attendance === "present" ? (
              <>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                  ✓ Here {entry.arrivedAt ? formatGameTime(entry.arrivedAt) : ""}
                </span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => setAttendanceAction(gameDay.code, entry.entryId, "no_show"), `${entry.name} marked as a no-show.`)}
                  className="h-9 px-1 font-medium text-zinc-500 underline-offset-2 hover:underline disabled:opacity-50"
                >
                  No-show
                </button>
              </>
            ) : (
              <>
                {entry.attendance === "no_show" ? (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-800 dark:bg-red-950 dark:text-red-200">No-show</span>
                ) : (
                  <span className="text-zinc-500">Not here yet</span>
                )}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => setAttendanceAction(gameDay.code, entry.entryId, "present"), `${entry.name} is here.`)}
                  className="h-9 rounded-lg bg-orange-600 px-3 font-semibold text-white disabled:opacity-50"
                >
                  Mark here
                </button>
                {entry.attendance !== "no_show" ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => setAttendanceAction(gameDay.code, entry.entryId, "no_show"), `${entry.name} marked as a no-show.`)}
                    className="h-9 px-1 font-medium text-zinc-500 underline-offset-2 hover:underline disabled:opacity-50"
                  >
                    No-show
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>
      {entry.status === "out" ? (
        entry.canRestore ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => restoreEntryAction(gameDay.code, entry.entryId), `${entry.name} is back on the line.`)}
            className="h-11 shrink-0 rounded-xl border-2 border-zinc-300 px-3 text-sm font-semibold active:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:active:bg-zinc-800"
          >
            Put back
          </button>
        ) : (
          <span className="shrink-0 text-sm text-zinc-500">Host is out</span>
        )
      ) : confirming === entry.entryId ? (
        <span className="flex shrink-0 gap-1">
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => removeEntryAction(gameDay.code, entry.entryId), `${entry.name} was removed.`)}
            className="h-11 rounded-xl bg-red-600 px-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            Remove
          </button>
          <button type="button" onClick={() => setConfirming(null)} className="h-11 rounded-xl px-2 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            Keep
          </button>
        </span>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(entry.entryId)}
          aria-label={`Remove ${entry.name}`}
          className="h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-red-600 active:bg-red-50 disabled:opacity-50 dark:active:bg-red-950/40"
        >
          Remove
        </button>
      )}
    </li>
  );

  const list = (title: string, entries: AdminEntry[], empty: string, note?: string) => (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-lg font-bold">
        {title} <span className="font-normal text-zinc-500">({entries.length})</span>
      </h2>
      {entries.length === 0 ? (
        <p className="px-1 text-zinc-500">{empty}</p>
      ) : (
        <ol className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {entries.map(row)}
        </ol>
      )}
      {note ? <p className="px-1 text-sm text-zinc-500">{note}</p> : null}
    </section>
  );

  const isAdmin = role === "admin";

  return (
    <div className="flex flex-col gap-5">
      <GameDaySettings
        gameDay={gameDay}
        readOnly={!isAdmin}
        onResult={(result, summary) => {
          if (result.gameDay) setGameDay(result.gameDay);
          setMessage(result.ok ? { tone: "info", text: summary } : { tone: "error", text: result.error });
        }}
      />
      <WhoWon
        gameDay={gameDay}
        onResult={(result) => {
          if (result.gameDay) setGameDay(result.gameDay);
          const finished = result.ok ? result.gameDay.court.history[0] : undefined;
          const score = finished && finished.scoreA !== null && finished.scoreB !== null ? ` ${finished.scoreA}–${finished.scoreB}` : "";
          setMessage(
            result.ok
              ? { tone: "info", text: finished ? `Game ${finished.number}: Team ${finished.winner} won${score}. Game ${finished.number + 1} is on.` : "Saved." }
              : { tone: "error", text: result.error },
          );
        }}
        onTeamsSaved={(result, gameNumber) => {
          if (result.gameDay) setGameDay(result.gameDay);
          setMessage(
            result.ok
              ? { tone: "info", text: `Teams saved for game ${gameNumber}. Every phone shows them now.` }
              : { tone: "error", text: result.error },
          );
        }}
        onScoreSaved={(result) => {
          if (result.gameDay) setGameDay(result.gameDay);
          if (!result.ok) setMessage({ tone: "error", text: result.error });
        }}
        onUndo={(result, undone) => {
          if (result.gameDay) setGameDay(result.gameDay);
          setMessage(
            result.ok
              ? { tone: "info", text: `Undone: Game ${undone.number} (Team ${undone.winner} won). Tap the right winner.` }
              : { tone: "error", text: result.error },
          );
        }}
      />
      <p className={`rounded-2xl p-3 font-semibold ${line.isConfirmed ? "bg-emerald-600 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>
        {Math.min(line.count, line.rosterSize)} of {line.rosterSize} · {line.isConfirmed ? "Confirmed" : `Need ${line.rosterSize - line.count} more`}
      </p>
      {message ? (
        <p
          role={message.tone === "error" ? "alert" : "status"}
          className={`rounded-2xl p-3 ${message.tone === "error" ? "bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-200" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"}`}
        >
          {message.text}
        </p>
      ) : null}
      {!isAdmin ? (
        <p className="px-1 text-sm text-zinc-500">
          {line.inLine.concat(line.waiting).filter((e) => e.attendance === "present").length} here. Players tap I&apos;m here when they
          arrive; an admin can fix attendance and add walk-ins.
        </p>
      ) : null}
      {isAdmin ? (
        <>
          <p className="px-1 text-sm text-zinc-500">
            Attendance: {line.inLine.concat(line.waiting).filter((e) => e.attendance === "present").length} here. Players tap
            I&apos;m here from 2 hours before tip-off; first to arrive plays first. Mark people here if they can&apos;t tap.
          </p>
          {list("In", line.inLine, "Nobody yet.", "Removing someone moves the next waiting player up. Their +1 goes too.")}
          {list("Waiting", line.waiting, "Nobody waiting.")}
          {list("Said no / removed", line.out, "Nobody.", "Put back returns them to the spot they had when they first said Yes.")}
          <WalkInForm
            code={gameDay.code}
            candidates={gameDay.walkInCandidates}
            onResult={(result, name) => {
              if (result.gameDay) setGameDay(result.gameDay);
              setMessage(result.ok ? { tone: "info", text: `${name} added as a walk-in and marked here.` } : { tone: "error", text: result.error });
            }}
          />
        </>
      ) : null}
      <DeleteGameDay code={gameDay.code} yesCount={line.inLine.length + line.waiting.length} gamesPlayed={gameDay.court.history.length} />
    </div>
  );
}
