import Link from "next/link";

export default function GameDayNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 py-12">
      <h1 className="text-2xl font-bold">We couldn&apos;t find that game day</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        It may have been deleted. Check the link from the group text. Codes look like 20261104-MDYMCA.
      </p>
      <Link href="/" className="font-semibold text-orange-600">
        See upcoming game days →
      </Link>
    </main>
  );
}
