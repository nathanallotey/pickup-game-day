"use client";

import { useState, useTransition } from "react";
import { updateGameDayAction, type LineActionResult } from "@/app/admin/actions";
import type { AdminGameDay } from "@/lib/game-day/admin-load";
import type { GameTeamSize } from "@/lib/line/constants";
import { gameTypeLabel, isGameTeamSize } from "@/lib/line/game-size";
import { GameTypePicker, VisibilityPicker } from "./game-options";

/** Admin: change the game type (3, 4 or 5 on a side) and whether the game day is public. */
export function GameDaySettings({
  gameDay,
  onResult,
  readOnly = false,
}: {
  gameDay: AdminGameDay;
  onResult: (result: LineActionResult, summary: string) => void;
  /** Creators see the game type but only admins change it. */
  readOnly?: boolean;
}) {
  const current = isGameTeamSize(gameDay.teamSize) ? gameDay.teamSize : 5;
  const [editing, setEditing] = useState(false);
  const [teamSize, setTeamSize] = useState<GameTeamSize>(current);
  const [isPublic, setIsPublic] = useState(gameDay.isPublic);
  const [pending, startTransition] = useTransition();
  const changed = teamSize !== current || isPublic !== gameDay.isPublic;

  function open() {
    setTeamSize(current);
    setIsPublic(gameDay.isPublic);
    setEditing(true);
  }

  function save() {
    startTransition(async () => {
      const result = await updateGameDayAction(gameDay.code, teamSize, isPublic);
      if (result.ok) setEditing(false);
      onResult(result, `Saved: ${gameTypeLabel(teamSize)}, ${isPublic ? "public" : "private"}.`);
    });
  }

  if (!editing) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="min-w-0">
          <p className="font-semibold">
            {gameTypeLabel(current)} · needs {current * 2}
          </p>
          <p className="text-sm text-zinc-500">
            {gameDay.isPublic ? "Public: listed on Active Game Days" : "Private: only people with the link"}
          </p>
        </div>
        {readOnly ? null : (
          <button
            type="button"
            onClick={open}
            className="h-11 shrink-0 rounded-xl border-2 border-zinc-300 px-4 text-sm font-semibold active:bg-zinc-100 dark:border-zinc-600 dark:active:bg-zinc-800"
          >
            Edit
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-4 rounded-3xl border-2 border-orange-600 p-3" aria-label="Edit game day">
      <GameTypePicker value={teamSize} onChange={setTeamSize} disabled={pending} />
      {teamSize !== current ? (
        <p className="-mt-2 text-sm text-zinc-500">
          The line re-sorts at {teamSize * 2}: the game day may confirm or go back to Not confirmed, and anyone who moves up from waiting
          gets a You&apos;re In email. Games already played keep their size.
        </p>
      ) : null}
      <VisibilityPicker isPublic={isPublic} onChange={setIsPublic} disabled={pending} />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!changed || pending}
          className="h-14 rounded-2xl bg-emerald-600 text-lg font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          disabled={pending}
          className="h-14 rounded-2xl border-2 border-zinc-300 text-lg font-semibold dark:border-zinc-600"
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
