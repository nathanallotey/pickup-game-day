"use client";

import { TEAM_SIZES, type GameTeamSize } from "@/lib/line/constants";
import { gameTypeLabel } from "@/lib/line/game-size";

const segment = (on: boolean) =>
  `flex min-h-14 flex-col items-center justify-center rounded-xl px-2 text-center ${
    on ? "bg-orange-600 text-white" : "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
  }`;

/** 3 on 3 / 4 on 4 / 5 on 5, with how many it takes to confirm. */
export function GameTypePicker({
  value,
  onChange,
  disabled,
}: {
  value: GameTeamSize;
  onChange: (teamSize: GameTeamSize) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">Game type</legend>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Game type">
        {TEAM_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            role="radio"
            aria-checked={value === size}
            disabled={disabled}
            onClick={() => onChange(size)}
            className={`${segment(value === size)} disabled:opacity-60`}
          >
            <span className="text-base font-bold">{gameTypeLabel(size)}</span>
            <span className="text-xs opacity-80">Needs {size * 2}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Private (link only) or public (also listed on Active Game Days). */
export function VisibilityPicker({
  isPublic,
  onChange,
  disabled,
}: {
  isPublic: boolean;
  onChange: (isPublic: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">Who can find it</legend>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Who can find it">
        <button
          type="button"
          role="radio"
          aria-checked={!isPublic}
          disabled={disabled}
          onClick={() => onChange(false)}
          className={`${segment(!isPublic)} disabled:opacity-60`}
        >
          <span className="text-base font-bold">Private</span>
          <span className="text-xs opacity-80">Only people with the link</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={isPublic}
          disabled={disabled}
          onClick={() => onChange(true)}
          className={`${segment(isPublic)} disabled:opacity-60`}
        >
          <span className="text-base font-bold">Public</span>
          <span className="text-xs opacity-80">On Active Game Days</span>
        </button>
      </div>
    </fieldset>
  );
}
