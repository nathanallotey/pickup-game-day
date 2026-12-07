"use client";

import { useMemo, useState, useTransition } from "react";
import { setTeamsAction, type LineActionResult } from "@/app/admin/actions";
import { formatHeight } from "@/components/game-day/format";
import type { AdminGameDay } from "@/lib/game-day/admin-load";
import type { PublicTeamPlayer } from "@/lib/game-day/public-state";

type TeamEditorProps = {
  gameDay: AdminGameDay;
  onSaved: (result: LineActionResult, gameNumber: number) => void;
  onCancel: () => void;
};

type Spot = "A" | "B" | "bench";

/**
 * Admin sets who is on which team, by tapping: move a player between teams,
 * bench them, or bring in anyone who's here. Only checked-in players can play.
 */
export function TeamEditor({ gameDay, onSaved, onCancel }: TeamEditorProps) {
  const { court } = gameDay;
  const game = court.current;
  // Up to the game type's size a side (5 for 5 on 5).
  const MAX_PER_TEAM = court.gameTeamSize;
  const gameNumber = game?.number ?? 1;

  // Everyone who could be on a team: the current teams, then the line (in order), then anyone else here.
  const people = useMemo(() => {
    const byId = new Map<string, PublicTeamPlayer>();
    for (const p of [...(game?.teamA ?? []), ...(game?.teamB ?? []), ...court.upNext, ...court.restOfLine, ...court.here]) {
      if (!byId.has(p.entryId)) byId.set(p.entryId, p);
    }
    return byId;
  }, [game, court.upNext, court.restOfLine, court.here]);

  const [teamA, setTeamA] = useState<string[]>(() => game?.teamA.map((p) => p.entryId) ?? []);
  const [teamB, setTeamB] = useState<string[]>(() => game?.teamB.map((p) => p.entryId) ?? []);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const bench = [...people.keys()].filter((id) => !teamA.includes(id) && !teamB.includes(id));
  const original = `${(game?.teamA ?? []).map((p) => p.entryId).join()}|${(game?.teamB ?? []).map((p) => p.entryId).join()}`;
  const changed = `${teamA.join()}|${teamB.join()}` !== original;
  const canSave = teamA.length > 0 && teamB.length > 0 && changed && !pending;

  function move(id: string, to: Spot) {
    setError(null);
    setTeamA((current) => {
      const without = current.filter((x) => x !== id);
      return to === "A" ? [...without, id] : without;
    });
    setTeamB((current) => {
      const without = current.filter((x) => x !== id);
      return to === "B" ? [...without, id] : without;
    });
  }

  function save() {
    startTransition(async () => {
      const result = await setTeamsAction(gameDay.code, gameNumber, teamA, teamB);
      if (result.ok) onSaved(result, gameNumber);
      else {
        setError(result.error);
        if (result.gameDay) onSaved(result, gameNumber);
      }
    });
  }

  const button = (label: string, onClick: () => void, disabled = false, primary = false) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || pending}
      className={`h-11 min-w-11 shrink-0 rounded-xl px-3 text-sm font-semibold disabled:opacity-40 ${
        primary
          ? "bg-orange-600 text-white active:bg-orange-700"
          : "border-2 border-zinc-300 active:bg-zinc-100 dark:border-zinc-600 dark:active:bg-zinc-800"
      }`}
    >
      {label}
    </button>
  );

  const row = (id: string, spot: Spot) => {
    const person = people.get(id);
    if (!person) return null;
    return (
      <li key={id} className="flex min-h-14 items-center gap-2 px-3 py-1.5">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{person.name}</p>
          <p className="text-sm text-zinc-500">{formatHeight(person.heightIn) ?? "No height"}</p>
        </div>
        {spot === "A" ? (
          <>
            {button("→ B", () => move(id, "B"), teamB.length >= MAX_PER_TEAM)}
            {button("Bench", () => move(id, "bench"))}
          </>
        ) : spot === "B" ? (
          <>
            {button("→ A", () => move(id, "A"), teamA.length >= MAX_PER_TEAM)}
            {button("Bench", () => move(id, "bench"))}
          </>
        ) : (
          <>
            {button("+ A", () => move(id, "A"), teamA.length >= MAX_PER_TEAM, true)}
            {button("+ B", () => move(id, "B"), teamB.length >= MAX_PER_TEAM, true)}
          </>
        )}
      </li>
    );
  };

  const list = (title: string, ids: string[], spot: Spot, empty: string) => (
    <section className="flex flex-col gap-1">
      <h3 className="px-1 font-bold">
        {title} <span className="font-normal text-zinc-500">({ids.length}{spot === "bench" ? "" : ` of ${MAX_PER_TEAM}`})</span>
      </h3>
      {ids.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 px-3 py-3 text-sm text-zinc-500 dark:border-zinc-700">{empty}</p>
      ) : (
        <ul className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {ids.map((id) => row(id, spot))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="flex flex-col gap-3" role="group" aria-label={`Edit teams for game ${gameNumber}`}>
      <p className="px-1 text-sm text-zinc-500">
        Tap to move players. Only people who are checked in can play. Anyone you take off the court goes to the front of the line.
      </p>
      {list("Team A", teamA, "A", "Nobody yet. Add players from below.")}
      {list("Team B", teamB, "B", "Nobody yet. Add players from below.")}
      {list("Here, not playing", bench, "bench", "Everyone who's here is on a team.")}
      {error ? (
        <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!canSave}
          className="h-14 rounded-2xl bg-emerald-600 text-lg font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save teams"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="h-14 rounded-2xl border-2 border-zinc-300 text-lg font-semibold dark:border-zinc-600"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
