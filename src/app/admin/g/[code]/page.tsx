import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminHeader } from "@/components/admin/admin-header";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { LineManager } from "@/components/admin/line-manager";
import { PageSkeleton } from "@/components/admin/page-skeleton";
import { requireGameDayManager } from "@/lib/auth";
import { appEnv } from "@/lib/env";
import { loadAdminGameDay } from "@/lib/game-day/admin-load";
import { formatGameDate, formatGameTime, formatShortDayTime } from "@/lib/time";

export const metadata: Metadata = { title: "Manage game day · PickUp Game Day" };

export default function ManageGameDayPage({ params }: PageProps<"/admin/g/[code]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
      <Suspense fallback={<PageSkeleton />}>
        <ManageGameDay params={params} />
      </Suspense>
    </main>
  );
}

async function ManageGameDay({ params }: { params: PageProps<"/admin/g/[code]">["params"] }) {
  const { code } = await params;
  // Admins, or the player who created this game day (they run the court only).
  const manager = await requireGameDayManager(code, `/admin/g/${code}`);
  const loaded = await loadAdminGameDay(code);
  if (!loaded) notFound();
  const isAdmin = manager.kind === "admin";
  const gameDay = isAdmin ? loaded : { ...loaded, walkInCandidates: [] };
  const shareUrl = new URL(`/g/${gameDay.code}`, appEnv().NEXT_PUBLIC_APP_URL).toString();

  return (
    <>
      <AdminHeader email={isAdmin ? manager.email : manager.firstName} current={null} isAdmin={isAdmin} />
      <div>
        <h1 className="text-2xl font-bold">{formatGameDate(gameDay.startsAt)}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          {formatGameTime(gameDay.startsAt)} · {gameDay.location.name}
        </p>
        <p className="font-mono text-sm text-zinc-500">{gameDay.code}</p>
        <p className="mt-1 text-sm text-zinc-500">
          RSVPs close {formatShortDayTime(gameDay.rsvpClosesAt)}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <CopyLinkButton url={shareUrl} />
        <Link
          href={`/g/${gameDay.code}`}
          className="flex h-12 items-center justify-center rounded-2xl border-2 border-zinc-300 font-semibold dark:border-zinc-700"
        >
          Player view
        </Link>
      </div>
      <LineManager initial={gameDay} role={isAdmin ? "admin" : "creator"} />
    </>
  );
}
