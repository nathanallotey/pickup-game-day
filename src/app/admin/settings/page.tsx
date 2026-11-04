import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminHeader } from "@/components/admin/admin-header";
import { PageSkeleton } from "@/components/admin/page-skeleton";
import { PlayersCanCreateToggle } from "@/components/admin/settings-form";
import { TestEmailForm } from "@/components/admin/test-email-form";
import { ChangePasswordForm } from "@/components/admin/change-password-form";
import { requireAdmin } from "@/lib/auth";
import { appEnv } from "@/lib/env";
import { getSettings } from "@/lib/services/settings";

export const metadata: Metadata = { title: "Settings · PickUp Game Day" };

export default function SettingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
      <Suspense fallback={<PageSkeleton />}>
        <Settings />
      </Suspense>
    </main>
  );
}

async function Settings() {
  const admin = await requireAdmin("/admin/settings");
  const settings = await getSettings();
  return (
    <>
      <AdminHeader email={admin.email} current="settings" />
      <h1 className="text-2xl font-bold">Settings</h1>
      <PlayersCanCreateToggle initial={settings.playersCanCreateGames} />
      <TestEmailForm defaultTo={admin.email} />
      <ChangePasswordForm email={admin.email} />
      <section className="flex flex-col gap-2 rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-semibold">Admins</h2>
        <ul className="text-zinc-700 dark:text-zinc-300">
          {appEnv().ADMIN_EMAILS.map((email) => (
            <li key={email}>{email}</li>
          ))}
        </ul>
        <p className="text-sm text-zinc-500">Set by ADMIN_EMAILS in the environment. Co-admins can be added later.</p>
      </section>
    </>
  );
}
