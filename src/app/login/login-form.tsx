"use client";

import { useActionState } from "react";
import { Field, PrimaryButton, inputClass } from "@/components/ui/field";
import { requestMagicLink, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestMagicLink, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div className="flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900" role="status">
        <p className="text-xl font-bold">Check your email</p>
        <p className="text-zinc-700 dark:text-zinc-300">
          If <span className="font-semibold">{state.email}</span> can sign in, a link is on its way. Open it on this
          phone, in this browser.
        </p>
        <p className="text-sm text-zinc-500">Nothing after a few minutes? Check spam, or try again.</p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <Field label="Email" htmlFor="email" error={state.status === "error" ? state.message : undefined}>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          defaultValue={state.status === "error" ? state.email : undefined}
          className={inputClass}
          aria-invalid={state.status === "error"}
          aria-describedby={state.status === "error" ? "email-error" : undefined}
          required
        />
      </Field>
      <PrimaryButton type="submit" pending={pending}>
        Email me a sign-in link
      </PrimaryButton>
    </form>
  );
}
