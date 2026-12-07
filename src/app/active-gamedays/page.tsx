import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listActiveGameDays } from "@/lib/game-day/active-list";
import { gameTypeLabel } from "@/lib/line/game-size";
import { formatGameDate, formatGameTime, formatShortDayTime } from "@/lib/time";

export const metadata: Metadata = {
  title: "Active game days · PickUp Game Day",
  description: "Public pickup games still taking RSVPs.",
};

export default function ActiveGameDaysPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
      <header className="flex flex-col gap-1">
        <Link href="/" className="text-sm font-semibold uppercase tracking-wide text-orange-600">
          PickUp Game Day
        </Link>
        <h1 className="text-3xl font-bold tracking-tight">Active game days</h1>
        <p className="text-zinc-600 dark:text-zinc-400">Public games still taking RSVPs. Tap one to get on the line.</p>
      </header>
      <Suspense fallback={<ListSkeleton />}>
        <ActiveList />
      </Suspense>
    </main>
  );
}

async function ActiveList() {
  await connection(); // per request: RSVP windows close as time passes
  const days = await listActiveGameDays(new Date());

  if (days.length === 0) {
    return (
      <p className="rounded-3xl border border-dashed border-zinc-300 p-6 text-center text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        No public game days are open right now. Check back later, or ask for the link in your group text.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {days.map((day) => {
        const filled = Math.min(day.count, day.rosterSize);
        return (
          <li key={day.code}>
            <Link
              href={`/g/${day.code}`}
              className="flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-4 active:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:active:bg-zinc-800"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold">{formatGameDate(day.startsAt)}</p>
                  <p className="text-zinc-700 dark:text-zinc-300">
                    {formatGameTime(day.startsAt)} · {gameTypeLabel(day.teamSize)}
                  </p>
                  <p className="truncate text-sm text-zinc-500">
                    {day.location.name}, {day.location.address}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${
                    day.isConfirmed ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {filled} of {day.rosterSize}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-zinc-500">
                  {day.isConfirmed
                    ? day.waiting > 0
                      ? `Confirmed · ${day.waiting} waiting`
                      : "Confirmed · join the waiting list"
                    : `Need ${day.rosterSize - filled} more`}{" "}
                  · RSVPs close {formatShortDayTime(day.rsvpClosesAt)}
                </span>
                <span className="shrink-0 font-semibold text-orange-600">Open →</span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ListSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3" aria-label="Loading game days">
      <div className="h-32 rounded-3xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-32 rounded-3xl bg-zinc-200 dark:bg-zinc-800" />
    </div>
  );
}
