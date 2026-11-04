"use client";

import { useState, useTransition } from "react";
import { previewEmailAction, sendTestEmailAction } from "@/app/admin/actions";
import { Field, inputClass } from "@/components/ui/field";

const KINDS = [
  { value: "confirmed", label: "Game Confirmed" },
  { value: "someone_dropped", label: "Spot Opened" },
  { value: "youre_in", label: "You're In" },
] as const;

/** Admin Settings: send one sample email to check Resend and the sending domain. */
export function TestEmailForm({ defaultTo }: { defaultTo: string }) {
  const [to, setTo] = useState(defaultTo);
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("confirmed");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900" aria-labelledby="test-email-heading">
      <div>
        <h2 id="test-email-heading" className="font-semibold">
          Send a test email
        </h2>
        <p className="text-sm text-zinc-500">
          Sends a sample to any address using the next game day. Use delivered@resend.dev to test without a real inbox.
        </p>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          startTransition(async () => {
            const response = await sendTestEmailAction(to, kind);
            setResult(
              response.ok
                ? { ok: true, text: `Sent${response.from ? ` from ${response.from}` : ""}. Resend id: ${response.id}` }
                : { ok: false, text: response.error },
            );
          });
        }}
      >
        <Field label="Send to" htmlFor="test-email-to">
          <input id="test-email-to" type="email" inputMode="email" autoCapitalize="none" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Which email" htmlFor="test-email-kind">
          <select id="test-email-kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={inputClass}>
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <button type="submit" disabled={pending || !to.trim()} className="h-12 rounded-2xl bg-orange-600 font-semibold text-white disabled:opacity-50">
            {pending ? "Working…" : "Send test email"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const response = await previewEmailAction(kind);
                setPreview(response.ok ? { subject: response.subject, html: response.html } : null);
              })
            }
            className="h-12 rounded-2xl border-2 border-zinc-300 font-semibold disabled:opacity-50 dark:border-zinc-700"
          >
            Preview
          </button>
        </div>
        {result ? (
          <p
            role={result.ok ? "status" : "alert"}
            className={`rounded-2xl p-3 text-sm ${result.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200" : "bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-200"}`}
          >
            {result.text}
          </p>
        ) : null}
      </form>
      {preview ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            <span className="text-zinc-500">Subject:</span> <span className="font-semibold">{preview.subject}</span>
          </p>
          <iframe
            title="Email preview"
            srcDoc={preview.html}
            sandbox=""
            className="h-[560px] w-full rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800"
          />
        </div>
      ) : null}
    </section>
  );
}
