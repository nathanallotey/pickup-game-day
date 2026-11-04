"use client";

import { useState, useTransition } from "react";
import { setPlayersCanCreateGamesAction } from "@/app/admin/actions";

export function PlayersCanCreateToggle({ initial }: { initial: boolean }) {
  const [enabled, setEnabled] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2 rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p id="players-create-label" className="font-semibold">
            Let any player create game days
          </p>
          <p className="text-sm text-zinc-500">
            Players sign in with the email they registered with. Off by default.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="players-create-label"
          disabled={pending}
          onClick={() => {
            const next = !enabled;
            setEnabled(next);
            startTransition(async () => {
              const result = await setPlayersCanCreateGamesAction(next);
              setEnabled(result.enabled);
              setError(result.ok ? null : (result.error ?? "Couldn't save."));
            });
          }}
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-60 ${enabled ? "bg-emerald-600" : "bg-zinc-300 dark:bg-zinc-700"}`}
        >
          <span className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-6" : ""}`} />
        </button>
      </div>
      <p className="text-sm font-medium" aria-live="polite">
        {error ? <span className="text-red-600">{error}</span> : enabled ? "On: players can create game days at /new." : "Off: only admins can create game days."}
      </p>
    </div>
  );
}
