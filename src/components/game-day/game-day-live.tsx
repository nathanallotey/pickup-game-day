"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { forgetThisDevice, imHere, removePlusOne, setResponse, type ActionResult } from "@/app/g/[code]/actions";
import type { GameDayState, Viewer } from "@/lib/game-day/public-state";
import { gameTypeLabel } from "@/lib/line/game-size";
import { formatGameDate, formatGameTime, formatShortDayTime } from "@/lib/time";
import { CourtView } from "./court-view";
import { GuestSheet } from "./guest-sheet";
import { RosterList } from "./roster-list";
import { SignUpSheet, type SignUpMode } from "./sign-up-sheet";
import { useLiveGameDay, type Connection } from "./use-live-game-day";

type Message = { tone: "error" | "info"; text: string };

export function GameDayLive({ initialState }: { initialState: GameDayState }) {
  const { state, replace, connection, deleted } = useLiveGameDay(initialState);
  const { gameDay, viewer } = state;
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<Message | null>(null);
  const [signUp, setSignUp] = useState<{ mode: SignUpMode; intent: "yes" | "no" } | null>(null);
  const [guestOpen, setGuestOpen] = useState(false);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const highlight = useMemo(
    () => new Set([viewer?.entryId, viewer?.guest?.entryId].filter((id): id is string => Boolean(id))),
    [viewer],
  );

  function handle(result: ActionResult) {
    if (result.ok) {
      replace(result.state);
      setMessage(result.notice ? { tone: "info", text: result.notice } : null);
    } else {
      if (result.state) replace(result.state);
      setMessage({ tone: "error", text: result.error });
    }
    return result.ok;
  }

  function tap(response: "yes" | "no") {
    if (!viewer) {
      setSignUp({ mode: response === "yes" ? "new" : "returning", intent: response });
      return;
    }
    startTransition(async () => {
      handle(await setResponse(gameDay.code, response));
    });
  }

  if (deleted) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">PickUp Game Day</p>
        <h1 className="text-3xl font-bold tracking-tight">{formatGameDate(gameDay.startsAt)}</h1>
        <Banner tone="info">This game day was deleted. Check the group text for the next one.</Banner>
        <Link
          href="/active-gamedays"
          className="flex h-12 items-center justify-center rounded-2xl border-2 border-zinc-300 font-semibold dark:border-zinc-700"
        >
          See active game days
        </Link>
      </div>
    );
  }

  const active = gameDay.status === "scheduled" || gameDay.status === "in_play";
  const onLine = viewer?.status === "in" || viewer?.status === "waiting";
  const canTapIn = active && !onLine && gameDay.rsvpOpen;
  const canTapOut = active && viewer?.status !== "out";
  const checkInOpen = active && gameDay.court.checkIn.open;
  const showImHere = checkInOpen && onLine;

  return (
    <>
      <div className="flex flex-col gap-5 pb-36">
        <header className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">PickUp Game Day</p>
            <LiveBadge connection={connection} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">{formatGameDate(gameDay.startsAt)}</h1>
          <p className="text-xl text-zinc-700 dark:text-zinc-300">
            {formatGameTime(gameDay.startsAt)} · {gameTypeLabel(gameDay.teamSize)}
          </p>
          {active && gameDay.rsvpOpen ? (
            <p className="text-sm text-zinc-500">RSVPs close {formatShortDayTime(gameDay.rsvpClosesAt)}</p>
          ) : null}
          <a
            href={gameDay.location.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 flex items-start gap-3 rounded-2xl border border-zinc-200 bg-white p-3 active:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:active:bg-zinc-800"
          >
            <span aria-hidden="true" className="mt-0.5 text-xl">📍</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{gameDay.location.name}</span>
              <span className="block text-zinc-600 dark:text-zinc-400">{gameDay.location.address}</span>
            </span>
            <span className="self-center text-sm font-semibold text-orange-600">Map →</span>
          </a>
        </header>

        {!active ? (
          <Banner tone="info">
            {gameDay.status === "canceled" ? "This game day was canceled." : "This game day is over."}
          </Banner>
        ) : !gameDay.rsvpOpen ? (
          <Banner tone="info">
            RSVPs closed {formatShortDayTime(gameDay.rsvpClosesAt)}. You can still drop out.
          </Banner>
        ) : null}

        <CountCard state={state} />

        <YourStatus
          viewer={viewer}
          rsvpOpen={gameDay.rsvpOpen && active}
          pending={pending}
          onFindMe={() => setSignUp({ mode: "returning", intent: "yes" })}
          onBringGuest={() => setGuestOpen(true)}
          checkInOpen={checkInOpen}
          onGuestHere={() => startTransition(async () => void handle(await imHere(gameDay.code, "guest")))}
          onRemoveGuest={() => startTransition(async () => void handle(await removePlusOne(gameDay.code)))}
          onNotMe={() => startTransition(async () => void handle(await forgetThisDevice(gameDay.code)))}
        />

        <CourtView court={gameDay.court} highlight={highlight} />

        {gameDay.court.phase === "before" ? (
        <>
        <section className="flex flex-col gap-2" aria-labelledby="in-heading">
          <h2 id="in-heading" className="px-1 text-lg font-bold">
            {gameDay.isConfirmed ? `Confirmed ${gameDay.rosterSize}` : `In (${gameDay.count} of ${gameDay.rosterSize})`}
          </h2>
          <RosterList
            entries={gameDay.inLine}
            highlight={highlight}
            openSpots={gameDay.needed}
          />
        </section>

        <section className="flex flex-col gap-2" aria-labelledby="waiting-heading">
          <h2 id="waiting-heading" className="px-1 text-lg font-bold">
            Waiting {gameDay.waiting.length > 0 ? `(${gameDay.waiting.length})` : ""}
          </h2>
          <RosterList entries={gameDay.waiting} highlight={highlight} emptyText="Nobody waiting yet." />
          {gameDay.waiting.length > 0 ? (
            <p className="px-1 text-sm text-zinc-500">If someone in the first {gameDay.rosterSize} drops, the next person moves up.</p>
          ) : null}
        </section>
        </>
        ) : null}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex max-w-md flex-col gap-2 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {message ? (
            <p
              role={message.tone === "error" ? "alert" : "status"}
              className={`rounded-xl px-3 py-2 text-sm ${
                message.tone === "error"
                  ? "bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-200"
                  : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
              }`}
            >
              {message.text}
            </p>
          ) : null}
          {showImHere ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => startTransition(async () => void handle(await imHere(gameDay.code, "self")))}
                disabled={pending || viewer?.checkedIn}
                aria-pressed={viewer?.checkedIn}
                className={`h-14 rounded-2xl text-lg font-semibold transition-colors disabled:cursor-not-allowed ${
                  viewer?.checkedIn ? "bg-emerald-600 text-white" : "bg-orange-600 text-white active:bg-orange-700"
                }`}
              >
                {viewer?.checkedIn ? "✓ You're here" : "I'm here"}
              </button>
              <button
                type="button"
                onClick={() => tap("no")}
                disabled={pending || !canTapOut}
                className="h-14 rounded-2xl border-2 border-zinc-300 text-lg font-semibold text-zinc-800 active:bg-zinc-100 disabled:cursor-not-allowed dark:border-zinc-700 dark:text-zinc-100 dark:active:bg-zinc-900"
              >
                I&apos;m Out
              </button>
            </div>
          ) : active ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => tap("yes")}
                disabled={pending || !canTapIn}
                aria-pressed={onLine}
                className={`h-14 rounded-2xl text-lg font-semibold transition-colors disabled:cursor-not-allowed ${
                  onLine
                    ? "bg-emerald-600 text-white"
                    : "bg-orange-600 text-white active:bg-orange-700 disabled:bg-zinc-300 disabled:text-zinc-600 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-400"
                }`}
              >
                {onLine ? "✓ You're In" : gameDay.rsvpOpen ? "I'm In" : "RSVPs closed"}
              </button>
              <button
                type="button"
                onClick={() => tap("no")}
                disabled={pending || !canTapOut}
                aria-pressed={viewer?.status === "out"}
                className={`h-14 rounded-2xl border-2 text-lg font-semibold transition-colors disabled:cursor-not-allowed ${
                  viewer?.status === "out"
                    ? "border-zinc-700 bg-zinc-700 text-white dark:border-zinc-300 dark:bg-zinc-300 dark:text-zinc-900"
                    : "border-zinc-300 text-zinc-800 active:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:active:bg-zinc-900"
                }`}
              >
                {viewer?.status === "out" ? "You're Out" : "I'm Out"}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <SignUpSheet
        open={signUp !== null}
        mode={signUp?.mode ?? "new"}
        code={gameDay.code}
        rsvpOpen={gameDay.rsvpOpen}
        onModeChange={(mode) => setSignUp((current) => (current ? { ...current, mode } : current))}
        onClose={() => setSignUp(null)}
        onResult={(result, mode) => {
          const intent = signUp?.intent;
          setSignUp(null);
          const ok = handle(result);
          // A returning player tapped I'm In / I'm Out before we knew them: finish what they started.
          if (ok && mode === "returning" && intent && result.ok) {
            const status = result.state.viewer?.status;
            const alreadyDone = intent === "yes" ? status === "in" || status === "waiting" : status === "out";
            if (!alreadyDone && (intent === "no" || result.state.gameDay.rsvpOpen)) {
              startTransition(async () => {
                const followUp = await setResponse(result.state.gameDay.code, intent);
                handle(followUp.ok && result.notice ? { ...followUp, notice: result.notice } : followUp);
              });
            }
          }
        }}
      />
      <GuestSheet
        open={guestOpen}
        code={gameDay.code}
        onClose={() => setGuestOpen(false)}
        onResult={(result) => {
          if (handle(result)) setGuestOpen(false);
        }}
      />
    </>
  );
}

function LiveBadge({ connection }: { connection: Connection }) {
  const label = connection === "live" ? "Live" : connection === "connecting" ? "Connecting…" : "Auto-refresh";
  return (
    <span className="flex items-center gap-1.5 text-sm text-zinc-500" aria-live="polite">
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${connection === "live" ? "animate-pulse bg-emerald-500" : "bg-zinc-400"}`}
      />
      {label}
    </span>
  );
}

function Banner({ tone, children }: { tone: "info"; children: React.ReactNode }) {
  return (
    <p
      className={
        tone === "info" ? "rounded-2xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200" : ""
      }
    >
      {children}
    </p>
  );
}

function CountCard({ state }: { state: GameDayState }) {
  const { count, rosterSize, needed, isConfirmed, waiting } = state.gameDay;
  const filled = Math.min(count, rosterSize);
  return (
    <section
      aria-live="polite"
      className={`flex flex-col gap-3 rounded-3xl p-5 ${
        isConfirmed ? "bg-emerald-600 text-white" : "bg-zinc-900 text-white dark:bg-zinc-800"
      }`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-5xl font-bold tabular-nums">
          {filled} <span className="text-2xl font-semibold opacity-80">of {rosterSize}</span>
        </p>
        <span className="rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">
          {isConfirmed ? "Confirmed" : "Not confirmed"}
        </span>
      </div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${rosterSize}, minmax(0, 1fr))` }} aria-hidden="true">
        {Array.from({ length: rosterSize }, (_, i) => (
          <span key={i} className={`h-2 rounded-full ${i < filled ? "bg-white" : "bg-white/25"}`} />
        ))}
      </div>
      <p className="text-lg font-medium">
        {isConfirmed
          ? waiting.length > 0
            ? `Game on. ${waiting.length} waiting.`
            : "Game on."
          : `Need ${needed} more to confirm.`}
      </p>
    </section>
  );
}

type YourStatusProps = {
  viewer: Viewer | null;
  rsvpOpen: boolean;
  checkInOpen: boolean;
  onGuestHere: () => void;
  pending: boolean;
  onFindMe: () => void;
  onBringGuest: () => void;
  onRemoveGuest: () => void;
  onNotMe: () => void;
};

function YourStatus({
  viewer,
  rsvpOpen,
  checkInOpen,
  onGuestHere,
  pending,
  onFindMe,
  onBringGuest,
  onRemoveGuest,
  onNotMe,
}: YourStatusProps) {
  const card = "flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";

  if (!viewer) {
    return (
      <section className={card}>
        <p className="text-lg font-semibold">Playing? Tap I&apos;m In to get on the line.</p>
        <button type="button" onClick={onFindMe} className="h-11 self-start text-base font-medium text-orange-600">
          Been here before? Find me →
        </button>
      </section>
    );
  }

  const headline =
    viewer.checkedIn && viewer.arrivalPosition !== null
      ? `You're here · #${viewer.arrivalPosition} to arrive`
      : viewer.status === "in"
      ? `You're in · #${viewer.position}`
      : viewer.status === "waiting"
        ? `You're waiting · #${viewer.waitingPosition} in line`
        : viewer.status === "out"
          ? "You're out"
          : `Hi ${viewer.firstName}. Playing?`;
  const detail =
    viewer.checkedIn
      ? "Playing order is first to arrive, first to play."
      : checkInOpen && (viewer.status === "in" || viewer.status === "waiting")
        ? "At the gym? Tap I'm here. First to arrive plays first."
        : viewer.status === "waiting"
      ? "You'll move up automatically if someone in the first 10 drops."
      : viewer.status === "out" && rsvpOpen
        ? "Changed your mind? Tap I'm In."
        : null;
  const onLine = viewer.status === "in" || viewer.status === "waiting";

  return (
    <section className={card}>
      <div>
        <p className="text-xl font-bold">{headline}</p>
        {detail ? <p className="text-zinc-600 dark:text-zinc-400">{detail}</p> : null}
      </div>

      {onLine ? (
        viewer.guest ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-zinc-100 px-3 py-2 dark:bg-zinc-800">
            <p>
              Your +1: <span className="font-semibold">{viewer.guest.name}</span>{" "}
              <span className="text-zinc-500">
                ({viewer.guest.checkedIn ? "here" : viewer.guest.status === "in" ? "in" : "waiting"})
              </span>
            </p>
            {checkInOpen && !viewer.guest.checkedIn ? (
              <button
                type="button"
                onClick={onGuestHere}
                disabled={pending}
                className="h-11 shrink-0 rounded-xl bg-orange-600 px-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {viewer.guest.firstName} is here
              </button>
            ) : !checkInOpen ? (
              <button
                type="button"
                onClick={onRemoveGuest}
                disabled={pending}
                className="h-11 shrink-0 px-2 font-medium text-red-600 disabled:opacity-50"
              >
                Remove
              </button>
            ) : null}
          </div>
        ) : rsvpOpen ? (
          <button
            type="button"
            onClick={onBringGuest}
            disabled={pending}
            className="h-12 rounded-2xl border-2 border-dashed border-zinc-300 font-semibold text-zinc-700 active:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:active:bg-zinc-800"
          >
            + Bring a +1
          </button>
        ) : null
      ) : null}

      <button
        type="button"
        onClick={onNotMe}
        disabled={pending}
        className="h-10 self-start text-sm text-zinc-500 underline-offset-2 hover:underline"
      >
        Not {viewer.name}? Switch player
      </button>
    </section>
  );
}
