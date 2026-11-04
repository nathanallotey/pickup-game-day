"use client";

import { useState, useTransition } from "react";
import { addWalkInAction, type LineActionResult } from "@/app/admin/actions";
import { Field, inputClass } from "@/components/ui/field";

type WalkInFormProps = {
  code: string;
  candidates: { playerId: string; name: string }[];
  onResult: (result: LineActionResult, name: string) => void;
};

const NEW = "__new__";

/** Add someone who showed up without an RSVP. Works any time, even after the cutoff. */
export function WalkInForm({ code, candidates, onResult }: WalkInFormProps) {
  const [choice, setChoice] = useState(candidates[0]?.playerId ?? NEW);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [pending, startTransition] = useTransition();
  const isNew = choice === NEW;

  function submit() {
    const name = isNew ? `${firstName.trim()} ${lastName.trim()}`.trim() : (candidates.find((c) => c.playerId === choice)?.name ?? "");
    startTransition(async () => {
      const result = await addWalkInAction(code, isNew ? { firstName, lastName } : { playerId: choice });
      if (result.ok) {
        setFirstName("");
        setLastName("");
        setChoice(NEW);
      }
      onResult(result, name);
    });
  }

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" aria-labelledby="walk-in-heading">
      <div>
        <h2 id="walk-in-heading" className="text-lg font-bold">
          Add a walk-in
        </h2>
        <p className="text-sm text-zinc-500">Showed up without an RSVP? They join the line and are marked here now.</p>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label="Who" htmlFor="walk-in-who">
          <select id="walk-in-who" value={choice} onChange={(e) => setChoice(e.target.value)} className={inputClass}>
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
            <Field label="First name" htmlFor="walk-in-first">
              <input id="walk-in-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoCapitalize="words" autoComplete="off" className={inputClass} />
            </Field>
            <Field label="Last name" htmlFor="walk-in-last">
              <input id="walk-in-last" value={lastName} onChange={(e) => setLastName(e.target.value)} autoCapitalize="words" autoComplete="off" className={inputClass} />
            </Field>
          </div>
        ) : null}
        <button
          type="submit"
          disabled={pending || (isNew && (!firstName.trim() || !lastName.trim()))}
          className="h-12 rounded-2xl bg-orange-600 font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Adding…" : "Add walk-in"}
        </button>
      </form>
    </section>
  );
}
