import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSettings } from "@/lib/services/settings";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">PickUp Game Day</h1>
      <p className="text-base text-foreground/70">Open the link from the group text to RSVP for a game.</p>
      <Link
        href="/active-gamedays"
        className="flex h-12 items-center justify-center rounded-2xl border-2 border-zinc-300 font-semibold active:bg-zinc-100 dark:border-zinc-700 dark:active:bg-zinc-800"
      >
        See active game days
      </Link>
      <Suspense fallback={null}>
        <CreateLink />
      </Suspense>
      <Link href="/login" className="mt-6 text-sm text-zinc-500 underline-offset-2 hover:underline">
        Admin sign in
      </Link>
    </main>
  );
}

async function CreateLink() {
  await connection(); // read the setting per request, never at build time
  const settings = await getSettings().catch(() => null);
  if (!settings?.playersCanCreateGames) return null;
  return (
    <Link href="/new" className="flex h-12 items-center justify-center rounded-2xl bg-orange-600 font-semibold text-white">
      Create a game day
    </Link>
  );
}
