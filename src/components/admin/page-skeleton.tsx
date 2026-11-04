export function PageSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-4" aria-label="Loading">
      <div className="h-6 w-40 rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-11 w-64 rounded-full bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-28 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-28 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
    </div>
  );
}
