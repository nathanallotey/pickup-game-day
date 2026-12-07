"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { createGameDaysAction, type CreateResult } from "@/app/new/actions";
import { Field, PrimaryButton, inputClass } from "@/components/ui/field";
import {
  MAX_GAME_DAYS_PER_BATCH,
  MAX_WEEKS,
  WEEKDAYS,
  gameDayCode,
  isValidLocalDate,
  isoWeekday,
  planDates,
} from "@/lib/schedule/plan";
import { formatGameDate, formatGameTime } from "@/lib/time";
import { DEFAULT_TEAM_SIZE, type GameTeamSize } from "@/lib/line/constants";
import { CopyLinkButton } from "./copy-link-button";
import { GameTypePicker, VisibilityPicker } from "./game-options";

export type LocationOption = { id: string; name: string; address: string; code: string; isDefault: boolean };

type CreateGameDayFormProps = {
  locations: LocationOption[];
  today: string;
  /** Admins manage game days afterward; a player who creates one can run its court. */
  isAdmin: boolean;
};

const NEW_LOCATION = "__new__";

export function CreateGameDayForm({ locations, today, isAdmin }: CreateGameDayFormProps) {
  const defaultLocation = locations.find((l) => l.isDefault) ?? locations[0];
  const [startDate, setStartDate] = useState(today);
  const [startTime, setStartTime] = useState("");
  const [locationId, setLocationId] = useState(defaultLocation?.id ?? NEW_LOCATION);
  const [newLocation, setNewLocation] = useState({ name: "", address: "", code: "" });
  const [recurring, setRecurring] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>(() => (isValidLocalDate(today) ? [isoWeekday(today)] : []));
  // Until the admin picks days themselves, the selected day follows the chosen date.
  const [weekdaysTouched, setWeekdaysTouched] = useState(false);
  const [weeks, setWeeks] = useState("4");
  const [teamSize, setTeamSize] = useState<GameTeamSize>(DEFAULT_TEAM_SIZE);
  const [isPublic, setIsPublic] = useState(false);
  const [result, setResult] = useState<CreateResult | null>(null);
  const [pending, startTransition] = useTransition();

  const locationCode =
    locationId === NEW_LOCATION ? newLocation.code.toUpperCase() : (locations.find((l) => l.id === locationId)?.code ?? "");

  const preview = useMemo(() => {
    if (!isValidLocalDate(startDate)) return [];
    const weekCount = Number(weeks);
    if (recurring && (!Number.isInteger(weekCount) || weekCount < 1 || weekCount > MAX_WEEKS)) return [];
    return planDates({ startDate, recurring: recurring ? { weekdays, weeks: weekCount } : null });
  }, [startDate, recurring, weekdays, weeks]);

  const errors = result && !result.ok ? (result.fieldErrors ?? {}) : {};
  const invalid = (key: string) => ({ "aria-invalid": Boolean(errors[key]) });

  function toggleWeekday(iso: number) {
    setWeekdaysTouched(true);
    setWeekdays((current) => (current.includes(iso) ? current.filter((d) => d !== iso) : [...current, iso].sort()));
  }

  function changeStartDate(value: string) {
    setStartDate(value);
    if (!weekdaysTouched && isValidLocalDate(value)) setWeekdays([isoWeekday(value)]);
  }

  function submit() {
    startTransition(async () => {
      setResult(
        await createGameDaysAction({
          startDate,
          startTime,
          recurring: recurring ? { weekdays, weeks: Number(weeks) } : null,
          location: locationId === NEW_LOCATION ? { newLocation } : { locationId },
          teamSize,
          isPublic,
        }),
      );
    });
  }

  if (result?.ok) {
    return (
      <section className="flex flex-col gap-4" aria-live="polite">
        <div className="rounded-3xl bg-emerald-600 p-5 text-white">
          <p className="text-2xl font-bold">
            {result.created.length === 1 ? "Game day created" : `${result.created.length} game days created`}
          </p>
          <p className="opacity-90">Copy a link and drop it in the group text.</p>
        </div>
        <ul className="flex flex-col gap-3">
          {result.created.map((game) => (
            <li key={game.code} className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div>
                <p className="font-semibold">
                  {formatGameDate(game.startsAt)} · {formatGameTime(game.startsAt)}
                </p>
                <p className="font-mono text-sm text-zinc-500">{game.code}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <CopyLinkButton url={game.url} />
                <Link
                  href={`/admin/g/${game.code}`}
                  className="flex h-12 items-center justify-center rounded-2xl border-2 border-zinc-300 font-semibold dark:border-zinc-700"
                >
                  {isAdmin ? "Manage" : "Run the court"}
                </Link>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setResult(null)} className="h-12 font-semibold text-orange-600">
          Create another
        </button>
      </section>
    );
  }

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={recurring ? "First date" : "Date"} htmlFor="startDate" error={errors.startDate}>
          <input
            id="startDate"
            type="date"
            min={today}
            value={startDate}
            onChange={(e) => changeStartDate(e.target.value)}
            className={inputClass}
            {...invalid("startDate")}
            required
          />
        </Field>
        <Field label="Start time" htmlFor="startTime" error={errors.startTime}>
          <input
            id="startTime"
            type="time"
            step={300}
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            className={inputClass}
            {...invalid("startTime")}
            required
          />
        </Field>
      </div>

      <Field label="Location" htmlFor="location" error={errors.locationId}>
        <select id="location" value={locationId} onChange={(e) => setLocationId(e.target.value)} className={inputClass}>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.name} ({location.code})
            </option>
          ))}
          <option value={NEW_LOCATION}>+ New location…</option>
        </select>
      </Field>
      {locationId !== NEW_LOCATION ? (
        <p className="-mt-3 text-sm text-zinc-500">{locations.find((l) => l.id === locationId)?.address}</p>
      ) : (
        <fieldset className="flex flex-col gap-3 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
          <legend className="px-1 text-sm font-semibold">New location</legend>
          <Field label="Name" htmlFor="locName" error={errors["newLocation.name"]}>
            <input id="locName" value={newLocation.name} onChange={(e) => setNewLocation({ ...newLocation, name: e.target.value })} className={inputClass} {...invalid("newLocation.name")} />
          </Field>
          <Field label="Address" htmlFor="locAddress" error={errors["newLocation.address"]}>
            <input id="locAddress" autoComplete="street-address" value={newLocation.address} onChange={(e) => setNewLocation({ ...newLocation, address: e.target.value })} className={inputClass} {...invalid("newLocation.address")} />
          </Field>
          <Field label="Code" htmlFor="locCode" error={errors["newLocation.code"]} hint="2–10 letters or numbers. Goes in the link, like MDYMCA.">
            <input
              id="locCode"
              autoCapitalize="characters"
              maxLength={10}
              value={newLocation.code}
              onChange={(e) => setNewLocation({ ...newLocation, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })}
              className={`${inputClass} font-mono uppercase`}
              {...invalid("newLocation.code")}
            />
          </Field>
        </fieldset>
      )}

      <GameTypePicker value={teamSize} onChange={setTeamSize} />
      <VisibilityPicker isPublic={isPublic} onChange={setIsPublic} />
      <p className="-mt-3 text-sm text-zinc-500">RSVPs close 30 minutes before the start time.</p>

      <label className="flex min-h-12 items-center gap-3 text-base font-medium">
        <input type="checkbox" className="h-6 w-6 accent-orange-600" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />
        Repeat weekly
      </label>

      {recurring ? (
        <fieldset className="flex flex-col gap-4 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
          <legend className="px-1 text-sm font-semibold">Repeat on</legend>
          <div className="grid grid-cols-7 gap-1" role="group" aria-label="Weekdays">
            {WEEKDAYS.map((day) => {
              const on = weekdays.includes(day.iso);
              return (
                <button
                  key={day.iso}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleWeekday(day.iso)}
                  className={`h-12 rounded-xl text-sm font-semibold ${
                    on ? "bg-orange-600 text-white" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {day.short}
                </button>
              );
            })}
          </div>
          {errors["recurring.weekdays"] ? <p className="text-sm text-red-600">{errors["recurring.weekdays"]}</p> : null}
          <Field label="For how many weeks?" htmlFor="weeks" error={errors["recurring.weeks"]}>
            <input id="weeks" inputMode="numeric" pattern="[0-9]*" value={weeks} onChange={(e) => setWeeks(e.target.value.replace(/\D/g, ""))} className={inputClass} {...invalid("recurring.weeks")} />
          </Field>
        </fieldset>
      ) : null}

      <section className="flex flex-col gap-2" aria-live="polite">
        <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
          {preview.length === 0
            ? "No game days with these settings"
            : preview.length === 1
              ? "Will create 1 game day"
              : `Will create ${preview.length} game days`}
        </h2>
        {preview.length > MAX_GAME_DAYS_PER_BATCH ? (
          <p className="text-sm text-red-600">That&apos;s more than {MAX_GAME_DAYS_PER_BATCH}. Pick fewer weeks.</p>
        ) : (
          <ul className="max-h-60 divide-y divide-zinc-200 overflow-y-auto rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {preview.map((date) => (
              <li key={date} className="flex items-center justify-between gap-3 px-3 py-2">
                <span>{formatGameDate(`${date}T18:00:00Z`)}</span>
                <span className="font-mono text-sm text-zinc-500">{locationCode ? gameDayCode(date, locationCode, 1) : "—"}</span>
              </li>
            ))}
          </ul>
        )}
        {preview.length > 0 ? (
          <p className="text-sm text-zinc-500">If a date already has a game here, its code gets -02, -03.</p>
        ) : null}
      </section>

      {result && !result.ok ? (
        <p role="alert" className="rounded-2xl bg-red-50 p-3 text-red-800 dark:bg-red-950/60 dark:text-red-200">
          {result.error}
        </p>
      ) : null}

      <PrimaryButton type="submit" pending={pending} disabled={preview.length === 0 || preview.length > MAX_GAME_DAYS_PER_BATCH}>
        {preview.length > 1 ? `Create ${preview.length} game days` : "Create game day"}
      </PrimaryButton>
    </form>
  );
}
