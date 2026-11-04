import type { PublicRosterEntry } from "@/lib/game-day/public-state";
import { formatHeight, formatWeight } from "./format";

type RosterListProps = {
  entries: readonly PublicRosterEntry[];
  /** Entry ids to highlight (the viewer and their +1). */
  highlight: ReadonlySet<string>;
  /** Show this many empty "Open spot" rows after the entries. */
  openSpots?: number;
  emptyText?: string;
};

export function RosterList({ entries, highlight, openSpots = 0, emptyText }: RosterListProps) {
  if (entries.length === 0 && openSpots === 0) {
    return <p className="px-1 py-3 text-zinc-500">{emptyText}</p>;
  }

  return (
    <ol className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
      {entries.map((entry, index) => {
        const isYou = highlight.has(entry.entryId);
        const stats = [formatHeight(entry.heightIn), formatWeight(entry.weightLb)].filter(Boolean).join(" · ");
        return (
          <li
            key={entry.entryId}
            className={`flex min-h-14 items-center gap-3 px-3 py-2 ${isYou ? "bg-orange-50 dark:bg-orange-950/40" : ""}`}
          >
            <span className="w-6 shrink-0 text-right text-sm font-semibold tabular-nums text-zinc-400">{index + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {entry.name}
                {isYou && !entry.isGuest ? <span className="ml-2 text-sm font-semibold text-orange-600">You</span> : null}
              </p>
              {entry.isGuest ? (
                <p className="truncate text-sm text-zinc-500">+1 with {entry.broughtBy}</p>
              ) : null}
            </div>
            {stats ? <span className="shrink-0 text-sm tabular-nums text-zinc-600 dark:text-zinc-400">{stats}</span> : null}
          </li>
        );
      })}
      {Array.from({ length: openSpots }, (_, i) => (
        <li key={`open-${i}`} className="flex min-h-14 items-center gap-3 px-3 py-2 text-zinc-400">
          <span className="w-6 shrink-0 text-right text-sm font-semibold tabular-nums">{entries.length + i + 1}</span>
          <span className="italic">Open spot</span>
        </li>
      ))}
    </ol>
  );
}
