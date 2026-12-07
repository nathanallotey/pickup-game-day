/**
 * Email content. Pure: every email has the date, time, location (with a map
 * link) and the game day link, in both HTML and plain text.
 */
import { formatGameDate, formatGameTime } from "@/lib/time";
import type { EmailKind } from "./plan";

export type EmailGameDay = {
  startsAt: string;
  locationName: string;
  locationAddress: string;
  mapsUrl: string;
  /** The game day page, e.g. https://…/g/20261104-MDYMCA */
  link: string;
};

/** Captured when the email is queued, so the text matches what happened. */
export type EmailDetails = {
  droppedNames?: string[];
  movedUpNames?: string[];
  /** On the line after the change, and how many are needed. */
  count?: number;
  rosterSize?: number;
};

export type RenderedEmail = { subject: string; html: string; text: string };

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "Someone";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function renderEmail(
  kind: EmailKind,
  { firstName, gameDay, details = {} }: { firstName: string; gameDay: EmailGameDay; details?: EmailDetails },
): RenderedEmail {
  const date = formatGameDate(gameDay.startsAt);
  const time = formatGameTime(gameDay.startsAt);
  const shortDate = date.replace(/^(\w{3})\w*,/, "$1"); // "Wed Nov 4"

  let subject: string;
  let headline: string;
  let lines: string[];
  let button: string;

  switch (kind) {
    case "confirmed":
      subject = `Game on: ${shortDate}, ${time}`;
      headline = `We have ${details.rosterSize ?? 10}. Game on!`;
      lines = [
        `Hi ${firstName}, the game is confirmed and you're in.`,
        "Can't make it anymore? Tap I'm Out on the game page so the next person gets your spot.",
      ];
      button = "Open the game page";
      break;
    case "someone_dropped": {
      const dropped = listNames(details.droppedNames ?? []);
      const movedUp = details.movedUpNames ?? [];
      const needed = Math.max(0, (details.rosterSize ?? 10) - (details.count ?? 10));
      subject = `Spot opened: ${shortDate}, ${time}`;
      headline = "A spot opened";
      lines = [
        `Hi ${firstName}, ${dropped} dropped out. You're still in.`,
        movedUp.length > 0
          ? `${listNames(movedUp)} moved up from the waiting list, so the game is still on.`
          : needed > 0
            ? `Nobody was waiting, so we're at ${details.count} of ${details.rosterSize}. Need ${needed} more to confirm. Know someone? Send them the link.`
            : "The game is still on.",
      ];
      button = "See who's playing";
      break;
    }
    case "youre_in":
      subject = `You're in: ${shortDate}, ${time}`;
      headline = "You're in!";
      lines = [
        `Hi ${firstName}, a spot opened and you moved up from the waiting list. You're in the first ${details.rosterSize ?? 10}.`,
        "Can't make it? Tap I'm Out on the game page so the next person gets your spot.",
      ];
      button = "Open the game page";
      break;
  }

  const text = [
    headline,
    "",
    ...lines,
    "",
    `When: ${date}, ${time}`,
    `Where: ${gameDay.locationName}, ${gameDay.locationAddress}`,
    `Map: ${gameDay.mapsUrl}`,
    "",
    `Game page: ${gameDay.link}`,
    "",
    "PickUp Game Day",
  ].join("\n");

  const p = (content: string) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:#18181b">${content}</p>`;
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f4f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<tr><td>
<p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#ea580c">PickUp Game Day</p>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#18181b">${escapeHtml(headline)}</h1>
${lines.map((line) => p(escapeHtml(line))).join("\n")}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;background:#f4f4f5;border-radius:12px">
<tr><td style="padding:14px 16px;font-size:15px;line-height:1.5;color:#18181b">
<strong>${escapeHtml(date)}, ${escapeHtml(time)}</strong><br>
${escapeHtml(gameDay.locationName)}<br>
<a href="${escapeHtml(gameDay.mapsUrl)}" style="color:#ea580c">${escapeHtml(gameDay.locationAddress)}</a>
</td></tr></table>
<a href="${escapeHtml(gameDay.link)}" style="display:block;background:#ea580c;color:#ffffff;text-align:center;font-size:17px;font-weight:600;text-decoration:none;padding:14px 16px;border-radius:12px">${escapeHtml(button)}</a>
<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#71717a">Or open: <a href="${escapeHtml(gameDay.link)}" style="color:#71717a">${escapeHtml(gameDay.link)}</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`;

  return { subject, html, text };
}
