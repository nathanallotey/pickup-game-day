"use client";

import { useState, useTransition } from "react";
import { addPlusOne, type ActionResult } from "@/app/g/[code]/actions";
import { Field, PrimaryButton, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";

type GuestSheetProps = {
  open: boolean;
  code: string;
  onClose: () => void;
  onResult: (result: ActionResult) => void;
};

export function GuestSheet({ open, code, onClose, onResult }: GuestSheetProps) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    startTransition(async () => {
      const result = await addPlusOne(code, {
        firstName: String(data.get("firstName") ?? ""),
        lastName: String(data.get("lastName") ?? ""),
      });
      setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
      if (result.ok || !result.fieldErrors) onResult(result);
    });
  }

  return (
    <Sheet open={open} onClose={onClose} title="Bring a +1">
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit(event.currentTarget);
        }}
      >
        <p className="text-zinc-600 dark:text-zinc-400">
          Your guest goes to the end of the line now. If you drop, they drop too.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Guest first name" htmlFor="guest-first" error={errors.firstName}>
            <input
              id="guest-first"
              name="firstName"
              autoComplete="off"
              autoCapitalize="words"
              className={inputClass}
              aria-invalid={Boolean(errors.firstName)}
              required
            />
          </Field>
          <Field label="Guest last name" htmlFor="guest-last" error={errors.lastName}>
            <input
              id="guest-last"
              name="lastName"
              autoComplete="off"
              autoCapitalize="words"
              className={inputClass}
              aria-invalid={Boolean(errors.lastName)}
              required
            />
          </Field>
        </div>
        <PrimaryButton type="submit" pending={pending}>
          Add my +1
        </PrimaryButton>
      </form>
    </Sheet>
  );
}
