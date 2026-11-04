import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GameDayLive } from "@/components/game-day/game-day-live";
import { loadGameDayState } from "@/lib/game-day/load-state";
import { getDevicePlayerId } from "@/lib/identity";

export const metadata: Metadata = {
  title: "Game day · PickUp Game Day",
  description: "Tap I'm In or I'm Out and see who's playing.",
};

export default function GameDayPage({ params }: PageProps<"/g/[code]">) {
  return (
    <main className="mx-auto w-full max-w-md px-4 pt-6">
      <Suspense fallback={<GameDaySkeleton />}>
        <GameDay params={params} />
      </Suspense>
    </main>
  );
}

async function GameDay({ params }: { params: PageProps<"/g/[code]">["params"] }) {
  const { code } = await params;
  const state = await loadGameDayState(code, await getDevicePlayerId());
  if (!state) notFound();
  return <GameDayLive initialState={state} />;
}

function GameDaySkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-5" aria-label="Loading game day">
      <div className="h-4 w-32 rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-9 w-56 rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-16 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-36 rounded-3xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-64 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
    </div>
  );
}
