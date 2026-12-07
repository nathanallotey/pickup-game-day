import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminHeader } from "@/components/admin/admin-header";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { PageSkeleton } from "@/components/admin/page-skeleton";
import { requireAdmin } from "@/lib/auth";
import { appEnv } from "@/lib/env";
import { listUpcomingGameDays } from "@/lib/game-day/admin-load";
import { gameTypeLabel } from "@/lib/line/game-size";
import { formatGameDate, formatGameTime } from "@/lib/time";

export const metadata: Metadata = { title: "Admin · PickUp Game Day" };

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
      <Suspense fallback={<PageSkeleton />}>
        <AdminGameDays />
      </Suspense>
    </main>
  );
}

async function AdminGameDays() {
  const admin = await requireAdmin("/admin");
  const gameDays = await listUpcomingGameDays(new Date());
  const base = appEnv().NEXT_PUBLIC_APP_URL;

  return (
    <>
      <AdminHeader email={admin.email} current="game-days" />
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Upcoming game days</h1>
      </div>
      {gameDays.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-3xl border border-dashed border-zinc-300 p-6 text-center dark:border-zinc-700">
          <p className="text-zinc-600 dark:text-zinc-400">No upcoming game days.</p>
          <Link href="/new" className="flex h-12 items-center justify-center rounded-2xl bg-orange-600 font-semibold text-white">
            Create a game day
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {gameDays.map((day) => (
            <li key={day.code} className="flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold">{formatGameDate(day.startsAt)}</p>
                  <p className="text-zinc-600 dark:text-zinc-400">
                    {formatGameTime(day.startsAt)} · {day.locationName}
                  </p>
                  <p className="text-sm text-zinc-500">
                    {gameTypeLabel(day.teamSize)} · {day.isPublic ? "Public" : "Private"}
                  </p>
                  <p className="font-mono text-sm text-zinc-500">{day.code}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${
                    day.isConfirmed ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {Math.min(day.count, day.rosterSize)}/{day.rosterSize}{day.waiting > 0 ? ` +${day.waiting}` : ""}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <CopyLinkButton url={new URL(`/g/${day.code}`, base).toString()} />
                <Link
                  href={`/admin/g/${day.code}`}
                  className="flex h-12 items-center justify-center rounded-2xl border-2 border-zinc-300 font-semibold active:bg-zinc-100 dark:border-zinc-700 dark:active:bg-zinc-800"
                >
                  Manage
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
