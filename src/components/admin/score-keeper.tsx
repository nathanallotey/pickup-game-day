"use client";

import { useEffect, useRef, useState } from "react";
import { setScoreAction, type LineActionResult } from "@/app/admin/actions";
import { addPoints, type Score } from "@/lib/line/score";

const SAVE_AFTER_MS = 600;
const STEPS = [-1, 1, 2, 3] as const;

type ScoreKeeperProps = {
  code: string;
  gameNumber: number;
  scoreA: number | null;
  scoreB: number | null;
  onSaved: (result: LineActionResult) => void;
  /** True while taps are waiting to be saved (the parent holds Who Won? until they are). */
  onBusyChange?: (busy: boolean) => void;
};

/**
 * Live score for the game on court. Taps update the screen at once and are
 * saved a moment after the last tap, so a run of baskets is one save; every
 * phone then shows the score. Keyed by game number in the parent, so a new
 * game starts from its own score.
 */
export function ScoreKeeper({ code, gameNumber, scoreA, scoreB, onSaved, onBusyChange }: ScoreKeeperProps) {
  const server: Score = { scoreA: scoreA ?? 0, scoreB: scoreB ?? 0 };
  // Taps not yet confirmed by the server. Null: show the server's score (another admin may be scoring).
  const [local, setLocal] = useState<Score | null>(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<Score | null>(null);
  const score = local ?? server;

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function save() {
    timer.current = null;
    const toSave = latest.current;
    if (!toSave) return;
    setSaving(true);
    void setScoreAction(code, gameNumber, toSave.scoreA, toSave.scoreB).then((result) => {
      setSaving(false);
      // Taps that came in while saving stay local; the next timer saves them.
      if (latest.current === toSave) {
        latest.current = null;
        setLocal(null);
        onBusyChange?.(false);
      }
      onSaved(result);
    });
  }

  function tap(side: "A" | "B", points: number) {
    const next = addPoints(latest.current ?? server, side, points);
    latest.current = next;
    setLocal(next);
    onBusyChange?.(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_AFTER_MS);
  }

  const row = (side: "A" | "B") => {
    const value = side === "A" ? score.scoreA : score.scoreB;
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between px-1">
          <span className="font-bold">Team {side}</span>
          <span className="text-4xl font-bold tabular-nums" aria-live="polite" aria-label={`Team ${side} score ${value}`}>
            {value}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {STEPS.map((points) => (
            <button
              key={points}
              type="button"
              onClick={() => tap(side, points)}
              disabled={points < 0 && value === 0}
              aria-label={points < 0 ? `Take a point off Team ${side}` : `Add ${points} to Team ${side}`}
              className={`h-12 rounded-xl text-lg font-semibold disabled:opacity-40 ${
                points < 0
                  ? "border-2 border-zinc-300 active:bg-zinc-100 dark:border-zinc-600 dark:active:bg-zinc-800"
                  : "bg-zinc-900 text-white active:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:active:bg-zinc-300"
              }`}
            >
              {points < 0 ? "−1" : `+${points}`}
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-zinc-100 p-3 dark:bg-zinc-800" aria-label={`Score, game ${gameNumber}`}>
      <div className="flex items-center justify-between px-1">
        <h3 className="font-bold">Score</h3>
        <span className="text-sm text-zinc-500">{saving || local ? "Saving…" : "Every phone sees it"}</span>
      </div>
      {row("A")}
      {row("B")}
    </section>
  );
}
