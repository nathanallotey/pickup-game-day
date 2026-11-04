"use client";

import { useEffect, useState } from "react";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older iOS / non-secure contexts: fall back to a hidden textarea.
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

type CopyLinkButtonProps = { url: string; label?: string; variant?: "primary" | "secondary" };

/** One tap copies the share link for the group text. */
export function CopyLinkButton({ url, label = "Copy link", variant = "primary" }: CopyLinkButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [state]);

  const styles =
    variant === "primary"
      ? "bg-orange-600 text-white active:bg-orange-700"
      : "border-2 border-zinc-300 text-zinc-800 active:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:active:bg-zinc-800";

  return (
    <button
      type="button"
      onClick={async () => setState((await copyText(url)) ? "copied" : "failed")}
      className={`flex h-12 items-center justify-center rounded-2xl px-4 font-semibold ${state === "copied" ? "bg-emerald-600 text-white" : styles}`}
      aria-live="polite"
      data-url={url}
    >
      {state === "copied" ? "✓ Copied" : state === "failed" ? "Couldn't copy" : label}
    </button>
  );
}
