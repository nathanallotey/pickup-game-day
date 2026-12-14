"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameDayState } from "@/lib/game-day/public-state";
import { publicEnv } from "@/lib/public-env";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export type Connection = "live" | "connecting" | "polling";

const POLL_MS = 20_000;
const realtimeConfigured = Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);

/**
 * Keeps a game day's state fresh on every open phone:
 *  - Supabase Realtime pings on any UPDATE to this game_days row → refetch.
 *  - Refetch when the tab comes back to the foreground or the network returns
 *    (phones drop sockets when asleep).
 *  - Poll every 20s whenever Realtime isn't connected.
 *  - A 404 (or a Realtime DELETE of this row) means the game day was deleted.
 * Older responses never overwrite newer ones (compared by game day version).
 */
export function useLiveGameDay(initial: GameDayState) {
  const [state, setState] = useState(initial);
  const [deleted, setDeleted] = useState(false);
  const [connection, setConnection] = useState<Connection>(realtimeConfigured ? "connecting" : "polling");
  const versionRef = useRef(initial.gameDay.version);
  const { id, code } = initial.gameDay;

  /** Apply state returned by one of our own actions: always newest for this viewer. */
  const replace = useCallback((next: GameDayState) => {
    versionRef.current = Math.max(versionRef.current, next.gameDay.version);
    setState(next);
  }, []);

  const refetch = useCallback(async () => {
    try {
      const response = await fetch(`/api/g/${encodeURIComponent(code)}/state`, { cache: "no-store" });
      if (response.status === 404) {
        setDeleted(true);
        return;
      }
      if (!response.ok) return;
      const next = (await response.json()) as GameDayState;
      if (next.gameDay.version >= versionRef.current) {
        versionRef.current = next.gameDay.version;
        setState(next);
      }
    } catch {
      // Offline or asleep; the next ping, focus, or poll will catch up.
    }
  }, [code]);

  useEffect(() => {
    if (!realtimeConfigured) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`game-day:${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_days", filter: `id=eq.${id}` }, (payload) => {
        const version = (payload.new as { version?: unknown }).version;
        if (typeof version !== "number" || version > versionRef.current) void refetch();
      })
      // DELETE events can't be filtered and carry only the primary key, so match the id here.
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "game_days" }, (payload) => {
        if ((payload.old as { id?: unknown }).id === id) void refetch();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnection("live");
          void refetch(); // catch up on anything missed while connecting
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConnection("polling");
        }
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, refetch]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refetch();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [refetch]);

  useEffect(() => {
    if (connection === "live") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refetch();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [connection, refetch]);

  return { state, replace, connection, deleted };
}
