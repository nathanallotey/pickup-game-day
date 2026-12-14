"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteGameDayAction } from "@/app/admin/actions";

/** Admins and the game day's creator: delete the game day for good, after a confirm step. */
export function DeleteGameDay({ code, yesCount, gamesPlayed }: { code: string; yesCount: number; gamesPlayed: number }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function remove() {
    setError(null);
    startTransition(async () => {
      const result = await deleteGameDayAction(code);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.replace(result.redirectTo);
      router.refresh();
    });
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="h-12 rounded-2xl border-2 border-red-300 font-semibold text-red-700 active:bg-red-50 dark:border-red-900 dark:text-red-300 dark:active:bg-red-950/60"
      >
        Delete game day
      </button>
    );
  }

  const lost = [
    yesCount > 0 ? `${yesCount} ${yesCount === 1 ? "player" : "players"} on the line` : null,
    gamesPlayed > 0 ? `${gamesPlayed} ${gamesPlayed === 1 ? "game" : "games"} and scores` : null,
  ].filter(Boolean);

  return (
    <section className="flex flex-col gap-3 rounded-3xl border-2 border-red-600 p-3" aria-label="Delete game day">
      <p className="font-semibold">Delete this game day?</p>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        This can&apos;t be undone. {lost.length > 0 ? `It removes ${lost.join(" and ")}. ` : ""}
        Nobody gets an email, and the link stops working, so let the group know yourself.
      </p>
      {error ? (
        <p role="alert" className="rounded-2xl bg-red-50 p-3 text-red-800 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={remove}
          disabled={pending}
          className="h-14 rounded-2xl bg-red-600 text-lg font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Deleting…" : "Delete"}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className="h-14 rounded-2xl border-2 border-zinc-300 text-lg font-semibold dark:border-zinc-600"
        >
          Keep it
        </button>
      </div>
    </section>
  );
}
