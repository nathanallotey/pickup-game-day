"use client";

import { useState, useTransition } from "react";
import { addPlayerAction, type LineActionResult } from "@/app/admin/actions";
import { Field, inputClass } from "@/components/ui/field";

type AddPlayerFormProps = {
  code: string;
  candidates: { playerId: string; name: string }[];
  onResult: (result: LineActionResult, name: string, checkedIn: boolean) => void;
};

const NEW = "__new__";

/**
 * Admins and the creator add someone by hand, any time (even after the RSVP
 * cutoff): a registered player or just a name. Their check-in stays pending
 * unless "They're here now" is on.
 */
export function AddPlayerForm({ code, candidates, onResult }: AddPlayerFormProps) {
  const [choice, setChoice] = useState(candidates[0]?.playerId ?? NEW);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [hereNow, setHereNow] = useState(false);
  const [pending, startTransition] = useTransition();
  const isNew = choice === NEW;

  function submit() {
    const name = isNew ? `${firstName.trim()} ${lastName.trim()}`.trim() : (candidates.find((c) => c.playerId === choice)?.name ?? "");
    const checkIn = hereNow;
    startTransition(async () => {
      const result = await addPlayerAction(code, isNew ? { firstName, lastName } : { playerId: choice }, checkIn);
      if (result.ok) {
        setFirstName("");
        setLastName("");
        setHereNow(false);
        setChoice(result.gameDay.walkInCandidates[0]?.playerId ?? NEW);
      }
      onResult(result, name, checkIn);
    });
  }

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" aria-labelledby="add-player-heading">
      <div>
        <h2 id="add-player-heading" className="text-lg font-bold">
          Add a player
        </h2>
        <p className="text-sm text-zinc-500">
          Adds them to the end of the line. They stay &ldquo;Not here yet&rdquo; until they tap I&apos;m here or you mark them here.
        </p>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label="Who" htmlFor="add-player-who">
          <select id="add-player-who" value={choice} onChange={(e) => setChoice(e.target.value)} className={inputClass}>
            {candidates.map((candidate) => (
              <option key={candidate.playerId} value={candidate.playerId}>
                {candidate.name}
              </option>
            ))}
            <option value={NEW}>+ Someone new…</option>
          </select>
        </Field>
        {isNew ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="First name" htmlFor="add-player-first">
              <input id="add-player-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoCapitalize="words" autoComplete="off" className={inputClass} />
            </Field>
            <Field label="Last name" htmlFor="add-player-last">
              <input id="add-player-last" value={lastName} onChange={(e) => setLastName(e.target.value)} autoCapitalize="words" autoComplete="off" className={inputClass} />
            </Field>
          </div>
        ) : null}
        <label className="flex min-h-12 items-center gap-3 rounded-2xl border border-zinc-200 px-3 dark:border-zinc-700">
          <input type="checkbox" checked={hereNow} onChange={(e) => setHereNow(e.target.checked)} className="size-5 accent-orange-600" />
          <span className="flex flex-col">
            <span className="font-semibold">They&apos;re here now</span>
            <span className="text-sm text-zinc-500">Check them in too (end of the arrival order).</span>
          </span>
        </label>
        <button
          type="submit"
          disabled={pending || (isNew && (!firstName.trim() || !lastName.trim()))}
          className="h-12 rounded-2xl bg-orange-600 font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Adding…" : hereNow ? "Add and check in" : "Add player"}
        </button>
      </form>
    </section>
  );
}
