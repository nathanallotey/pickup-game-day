import Link from "next/link";
import { signOut } from "@/app/login/actions";

type AdminHeaderProps = {
  email: string;
  current: "game-days" | "new" | "settings" | null;
  /** Players creating a game day see a reduced header. */
  isAdmin?: boolean;
};

export function AdminHeader({ email, current, isAdmin = true }: AdminHeaderProps) {
  const tab = (href: string, label: string, key: AdminHeaderProps["current"]) => (
    <Link
      href={href}
      aria-current={current === key ? "page" : undefined}
      className={`flex h-11 items-center rounded-full px-4 text-sm font-semibold ${
        current === key
          ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
          : "text-zinc-700 active:bg-zinc-100 dark:text-zinc-300 dark:active:bg-zinc-800"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <header className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">
          {isAdmin ? "Admin" : "PickUp Game Day"}
        </p>
        <form action={signOut} className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm text-zinc-500">{email}</span>
          <button type="submit" className="h-10 shrink-0 text-sm font-medium text-zinc-700 underline-offset-2 hover:underline dark:text-zinc-300">
            Sign out
          </button>
        </form>
      </div>
      {isAdmin ? (
        <nav className="-mx-1 flex gap-1 overflow-x-auto" aria-label="Admin">
          {tab("/admin", "Game days", "game-days")}
          {tab("/new", "New game day", "new")}
          {tab("/admin/settings", "Settings", "settings")}
        </nav>
      ) : null}
    </header>
  );
}
