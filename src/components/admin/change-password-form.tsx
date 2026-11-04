"use client";

import { useActionState } from "react";
import { changePassword } from "@/app/login/actions";
import { Field, inputClass } from "@/components/ui/field";

/** Admin → Settings: change your own sign-in password. */
export function ChangePasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(changePassword, { status: "idle" as const });

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" aria-labelledby="password-heading">
      <div>
        <h2 id="password-heading" className="font-semibold">
          Change password
        </h2>
        <p className="text-sm text-zinc-500">For {email}. At least 10 characters.</p>
      </div>
      <form action={action} className="flex flex-col gap-3">
        {/* Lets password managers save the new password against the right account. */}
        <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
        <Field label="New password" htmlFor="new-password">
          <input id="new-password" name="password" type="password" autoComplete="new-password" minLength={10} className={inputClass} required />
        </Field>
        <Field label="Type it again" htmlFor="confirm-password">
          <input id="confirm-password" name="confirm" type="password" autoComplete="new-password" className={inputClass} required />
        </Field>
        <button type="submit" disabled={pending} className="h-12 rounded-2xl bg-orange-600 font-semibold text-white disabled:opacity-50">
          {pending ? "Saving…" : "Change password"}
        </button>
        {state.status !== "idle" && state.message ? (
          <p
            role={state.status === "done" ? "status" : "alert"}
            className={`rounded-2xl p-3 text-sm ${
              state.status === "done"
                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                : "bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-200"
            }`}
          >
            {state.message}
          </p>
        ) : null}
      </form>
    </section>
  );
}
