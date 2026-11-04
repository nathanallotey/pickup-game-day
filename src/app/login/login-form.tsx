"use client";

import { useActionState, useState } from "react";
import { Field, PrimaryButton, inputClass } from "@/components/ui/field";
import {
  requestMagicLink,
  signInWithPassword,
  type LoginState,
  type PasswordLoginState,
} from "./actions";

/** Admins sign in with email + password. Players creating a game day can still ask for an email link. */
export function LoginForm({ next }: { next: string }) {
  const [mode, setMode] = useState<"password" | "link">("password");
  return mode === "password" ? (
    <PasswordForm next={next} onUseLink={() => setMode("link")} />
  ) : (
    <MagicLinkForm next={next} onUsePassword={() => setMode("password")} />
  );
}

function PasswordForm({ next, onUseLink }: { next: string; onUseLink: () => void }) {
  const [state, action, pending] = useActionState<PasswordLoginState, FormData>(signInWithPassword, { status: "idle" });
  const error = state.status === "error" ? state.message : undefined;

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="next" value={next} />
        <Field label="Email" htmlFor="email">
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            defaultValue={state.status === "error" ? state.email : undefined}
            className={inputClass}
            required
          />
        </Field>
        <Field label="Password" htmlFor="password" error={error}>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            className={inputClass}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "password-error" : undefined}
            required
          />
        </Field>
        <PrimaryButton type="submit" pending={pending}>
          Sign in
        </PrimaryButton>
      </form>
      <p className="text-sm text-zinc-500">
        Forgot your password? Ask the app owner to reset it with <code className="text-xs">npm run admin:password</code>.
      </p>
      <button type="button" onClick={onUseLink} className="h-11 self-start text-sm font-medium text-orange-600">
        Player creating a game day? Email me a link instead
      </button>
    </div>
  );
}

function MagicLinkForm({ next, onUsePassword }: { next: string; onUsePassword: () => void }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestMagicLink, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div className="flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900" role="status">
        <p className="text-xl font-bold">Check your email</p>
        <p className="text-zinc-700 dark:text-zinc-300">
          If <span className="font-semibold">{state.email}</span> can sign in, a link is on its way. Open it on this
          phone, in this browser.
        </p>
        <button type="button" onClick={onUsePassword} className="h-11 self-start text-sm font-medium text-orange-600">
          Admin? Sign in with a password
        </button>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <p className="text-zinc-600 dark:text-zinc-400">
        For players creating a game day (when admins allow it). Use the email you registered with.
      </p>
      <Field label="Email" htmlFor="link-email" error={state.status === "error" ? state.message : undefined}>
        <input
          id="link-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          defaultValue={state.status === "error" ? state.email : undefined}
          className={inputClass}
          aria-invalid={state.status === "error"}
          required
        />
      </Field>
      <PrimaryButton type="submit" pending={pending}>
        Email me a sign-in link
      </PrimaryButton>
      <button type="button" onClick={onUsePassword} className="h-11 self-start text-sm font-medium text-orange-600">
        Admin? Sign in with a password
      </button>
    </form>
  );
}
