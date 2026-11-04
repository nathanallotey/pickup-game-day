import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNextPath } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · PickUp Game Day" };

const errorMessages: Record<string, string> = {
  link: "That sign-in link didn't work or has expired. Request a new one.",
  not_allowed: "That email can't sign in here.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-10">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">PickUp Game Day</p>
        <h1 className="text-3xl font-bold tracking-tight">Sign in</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          For admins, and for players creating a game day. Players don&apos;t need to sign in to RSVP.
        </p>
      </div>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />}>
        <LoginBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginBody({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const error = first(params.error);
  const reason = first(params.reason)?.slice(0, 160);
  const next = safeNextPath(first(params.next), "/admin");
  return (
    <>
      {error && errorMessages[error] ? (
        <p role="alert" className="rounded-2xl bg-red-50 p-3 text-red-800 dark:bg-red-950/60 dark:text-red-200">
          {errorMessages[error]}
          {reason ? <span className="mt-1 block text-sm opacity-80">{reason}</span> : null}
        </p>
      ) : null}
      {first(params.signed_out) ? (
        <p role="status" className="rounded-2xl bg-emerald-50 p-3 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
          You&apos;re signed out.
        </p>
      ) : null}
      <LoginForm next={next} />
    </>
  );
}
