import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminHeader } from "@/components/admin/admin-header";
import { CreateGameDayForm } from "@/components/admin/create-game-day-form";
import { PageSkeleton } from "@/components/admin/page-skeleton";
import { getCreator, getSignedIn } from "@/lib/auth";
import { houstonToday } from "@/lib/schedule/plan";
import { listGameDaysCreatedBy } from "@/lib/game-day/admin-load";
import { gameTypeLabel } from "@/lib/line/game-size";
import { listLocations } from "@/lib/services/schedule";
import { formatGameDate, formatGameTime } from "@/lib/time";

export const metadata: Metadata = { title: "New game day · PickUp Game Day" };

export default function NewGameDayPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
      <Suspense fallback={<PageSkeleton />}>
        <NewGameDay />
      </Suspense>
    </main>
  );
}

async function NewGameDay() {
  const creator = await getCreator();
  if (!creator) {
    const signedIn = await getSignedIn();
    if (!signedIn) redirect("/login?next=/new");
    return (
      <div className="flex flex-col gap-3 py-6">
        <h1 className="text-2xl font-bold">Only admins can create game days right now</h1>
        <p className="text-zinc-600 dark:text-zinc-400">Ask an admin to turn on “Let any player create game days.”</p>
        <Link href="/" className="font-semibold text-orange-600">
          Back home →
        </Link>
      </div>
    );
  }

  const locations = await listLocations();
  const mine = creator.kind === "player" ? await listGameDaysCreatedBy(creator.playerId, new Date()) : [];
  const email = creator.kind === "admin" ? creator.email : creator.firstName;
  return (
    <>
      <AdminHeader email={email} current="new" isAdmin={creator.kind === "admin"} />
      <h1 className="text-2xl font-bold">New game day</h1>
      <CreateGameDayForm locations={locations} today={houstonToday(new Date())} isAdmin={creator.kind === "admin"} />
      {mine.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="mine-heading">
          <h2 id="mine-heading" className="px-1 text-lg font-bold">
            Your game days
          </h2>
          <ul className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {mine.map((day) => (
              <li key={day.code} className="flex min-h-14 items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0">
                  <span className="block font-medium">
                    {formatGameDate(day.startsAt)} · {formatGameTime(day.startsAt)}
                  </span>
                  <span className="block truncate text-sm text-zinc-500">
                    {gameTypeLabel(day.teamSize)} · {day.locationName}
                  </span>
                </span>
                <Link href={`/admin/g/${day.code}`} className="shrink-0 font-semibold text-orange-600">
                  Run the court →
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
