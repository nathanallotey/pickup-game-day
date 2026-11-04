"use client";

import { useState, useTransition } from "react";
import { identifyReturning, signUpAndJoin, type ActionResult } from "@/app/g/[code]/actions";
import { Field, PrimaryButton, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";

export type SignUpMode = "new" | "returning";

type SignUpSheetProps = {
  open: boolean;
  mode: SignUpMode;
  code: string;
  rsvpOpen: boolean;
  onModeChange: (mode: SignUpMode) => void;
  onClose: () => void;
  /** Called with the result of signing up (already In) or of finding a returning player. */
  onResult: (result: ActionResult, mode: SignUpMode) => void;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const text = (data: FormData, key: string) => String(data.get(key) ?? "");

export function SignUpSheet({ open, mode, code, rsvpOpen, onModeChange, onClose, onResult }: SignUpSheetProps) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bringGuest, setBringGuest] = useState(false);
  const [pending, startTransition] = useTransition();

  const err = (key: string) => errors[key];
  const invalid = (key: string) => ({
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? `${key}-error` : undefined,
  });

  function switchMode(next: SignUpMode) {
    setErrors({});
    onModeChange(next);
  }

  function submitNew(form: HTMLFormElement) {
    const data = new FormData(form);
    const profile = {
      firstName: text(data, "firstName"),
      lastName: text(data, "lastName"),
      phone: text(data, "phone"),
      email: text(data, "email"),
      heightFeet: text(data, "heightFeet"),
      heightInches: text(data, "heightInches"),
      weightLb: text(data, "weightLb"),
      age: text(data, "age"),
      birthMonth: text(data, "birthMonth"),
      birthYear: text(data, "birthYear"),
    };
    const guest = bringGuest ? { firstName: text(data, "guestFirstName"), lastName: text(data, "guestLastName") } : null;
    startTransition(async () => {
      const result = await signUpAndJoin(code, { profile, guest });
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (result.ok || !result.fieldErrors) onResult(result, "new");
    });
  }

  function submitReturning(form: HTMLFormElement) {
    const data = new FormData(form);
    startTransition(async () => {
      const result = await identifyReturning(code, { phoneOrEmail: text(data, "phoneOrEmail") });
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (result.ok || !result.fieldErrors) onResult(result, "returning");
    });
  }

  if (mode === "returning") {
    return (
      <Sheet open={open} onClose={onClose} title="Welcome back">
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submitReturning(event.currentTarget);
          }}
        >
          <Field
            label="Phone number or email"
            htmlFor="phoneOrEmail"
            error={err("phoneOrEmail")}
            hint="The one you signed up with. We'll remember this phone."
          >
            <input
              id="phoneOrEmail"
              name="phoneOrEmail"
              autoComplete="tel"
              className={inputClass}
              placeholder="713-555-1234"
              {...invalid("phoneOrEmail")}
              required
            />
          </Field>
          <PrimaryButton type="submit" pending={pending}>
            Find me
          </PrimaryButton>
          <button
            type="button"
            className="h-12 text-base font-medium text-orange-600"
            onClick={() => switchMode("new")}
          >
            First time? Sign up
          </button>
        </form>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} title="Get on the line">
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submitNew(event.currentTarget);
        }}
      >
        <button
          type="button"
          className="-mt-2 self-start text-base font-medium text-orange-600"
          onClick={() => switchMode("returning")}
        >
          Been here before? Find me →
        </button>

        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" htmlFor="firstName" error={err("firstName")}>
            <input id="firstName" name="firstName" autoComplete="given-name" autoCapitalize="words" className={inputClass} {...invalid("firstName")} required />
          </Field>
          <Field label="Last name" htmlFor="lastName" error={err("lastName")}>
            <input id="lastName" name="lastName" autoComplete="family-name" autoCapitalize="words" className={inputClass} {...invalid("lastName")} required />
          </Field>
        </div>

        <Field label="Phone" htmlFor="phone" error={err("phone")} hint="US numbers. Never shown to anyone.">
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="713-555-1234" className={inputClass} {...invalid("phone")} required />
        </Field>

        <Field label="Email (optional)" htmlFor="email" error={err("email")} hint="For game confirmed / you're in emails. Never shown.">
          <input id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" className={inputClass} {...invalid("email")} />
        </Field>

        <fieldset className="flex flex-col gap-3 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
          <legend className="px-1 text-sm font-semibold">Optional · shown on the roster</legend>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Height ft" htmlFor="heightFeet" error={err("heightFeet")}>
              <select id="heightFeet" name="heightFeet" className={inputClass} defaultValue="" {...invalid("heightFeet")}>
                <option value="">–</option>
                {[4, 5, 6, 7].map((ft) => (
                  <option key={ft} value={ft}>{`${ft} ft`}</option>
                ))}
              </select>
            </Field>
            <Field label="in" htmlFor="heightInches" error={err("heightInches")}>
              <select id="heightInches" name="heightInches" className={inputClass} defaultValue="" {...invalid("heightInches")}>
                <option value="">–</option>
                {Array.from({ length: 12 }, (_, inch) => (
                  <option key={inch} value={inch}>{`${inch} in`}</option>
                ))}
              </select>
            </Field>
            <Field label="Weight lb" htmlFor="weightLb" error={err("weightLb")}>
              <input id="weightLb" name="weightLb" inputMode="numeric" pattern="[0-9]*" placeholder="185" className={inputClass} {...invalid("weightLb")} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-3 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
          <legend className="px-1 text-sm font-semibold">Optional · never shown</legend>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Age" htmlFor="age" error={err("age")}>
              <input id="age" name="age" inputMode="numeric" pattern="[0-9]*" className={inputClass} {...invalid("age")} />
            </Field>
            <Field label="Birth month" htmlFor="birthMonth" error={err("birthMonth")}>
              <select id="birthMonth" name="birthMonth" className={inputClass} defaultValue="" {...invalid("birthMonth")}>
                <option value="">–</option>
                {MONTHS.map((month, index) => (
                  <option key={month} value={index + 1}>{month}</option>
                ))}
              </select>
            </Field>
            <Field label="Birth year" htmlFor="birthYear" error={err("birthYear")}>
              <input id="birthYear" name="birthYear" inputMode="numeric" pattern="[0-9]*" placeholder="1995" className={inputClass} {...invalid("birthYear")} />
            </Field>
          </div>
        </fieldset>

        <label className="flex min-h-12 items-center gap-3 text-base font-medium">
          <input
            type="checkbox"
            className="h-6 w-6 accent-orange-600"
            checked={bringGuest}
            onChange={(event) => setBringGuest(event.target.checked)}
          />
          Bring a +1
        </label>
        {bringGuest ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Guest first name" htmlFor="guestFirstName" error={err("guest.firstName")}>
              <input id="guestFirstName" name="guestFirstName" autoComplete="off" autoCapitalize="words" className={inputClass} {...invalid("guest.firstName")} />
            </Field>
            <Field label="Guest last name" htmlFor="guestLastName" error={err("guest.lastName")}>
              <input id="guestLastName" name="guestLastName" autoComplete="off" autoCapitalize="words" className={inputClass} {...invalid("guest.lastName")} />
            </Field>
          </div>
        ) : null}

        {!rsvpOpen ? (
          <p className="rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            RSVPs for this game are closed, so you can&apos;t join this one.
          </p>
        ) : null}

        <PrimaryButton type="submit" pending={pending} disabled={!rsvpOpen}>
          I&apos;m In
        </PrimaryButton>
      </form>
    </Sheet>
  );
}
