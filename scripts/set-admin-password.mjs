// Create an admin's Supabase Auth account, or reset its password. No emails are sent.
//
//   npm run admin:password                 # asks for the email (defaults to the first ADMIN_EMAILS)
//   npm run admin:password -- you@x.com
//
// Uses NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local, so it
// changes the same Supabase project the deployed app uses. The password is typed
// with input hidden and is never stored anywhere but Supabase (hashed).
import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admins = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

if (!url || !serviceKey) {
  fail(
    "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local.\n" +
      "  Supabase → Project Settings → API Keys: Project URL and the Secret (service_role) key.",
  );
}

const isTerminal = Boolean(process.stdin.isTTY);

/** A normal question in a terminal: readline shows the question and what you type. */
function askVisible(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

/**
 * A hidden question in a terminal: keystrokes are read directly in raw mode
 * and nothing is printed (no characters, no dots). Backspace works; Ctrl-C quits.
 */
function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let value = "";
    const finish = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
      resolve(value);
    };
    function onData(chunk) {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") return finish();
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\nCancelled. Nothing was changed.\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    }
    stdin.on("data", onData);
  });
}

/** Piped input (not a terminal): read every line once, never echo. */
let pipedLines;
async function askPiped(question) {
  process.stdout.write(question);
  if (!pipedLines) {
    let data = "";
    for await (const chunk of process.stdin) data += chunk;
    pipedLines = data.split(/\r?\n/);
  }
  process.stdout.write("\n");
  return pipedLines.shift() ?? "";
}

/** Ask a question; with `hidden`, nothing typed is shown. */
function ask(question, { hidden = false } = {}) {
  if (!isTerminal) return askPiped(question);
  return hidden ? askHidden(question) : askVisible(question);
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUserByEmail(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`Couldn't list users: ${error.message}`);
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 200) return null;
  }
  return null;
}

const defaultEmail = admins[0] ?? "";
const typed = process.argv[2] ?? (await ask(`Admin email${defaultEmail ? ` [${defaultEmail}]` : ""}: `));
const email = (typed.trim() || defaultEmail).trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("That doesn't look like an email address.");
if (!admins.includes(email)) {
  console.log(
    `\nNote: ${email} isn't in ADMIN_EMAILS. It can only sign in if it's also added as a co-admin (admins table).`,
  );
}

const password = await ask("New password (min 10 characters, typing is hidden): ", { hidden: true });
if (password.length < 10) fail("Use at least 10 characters.");
const confirm = await ask("Type it again: ", { hidden: true });
if (password !== confirm) fail("The two passwords don't match. Nothing was changed.");

const existing = await findUserByEmail(email);
if (existing) {
  const { error } = await supabase.auth.admin.updateUserById(existing.id, { password, email_confirm: true });
  if (error) fail(`Couldn't update the password: ${error.message}`);
  console.log(`\n✓ Password updated for ${email}.`);
} else {
  const { error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) fail(`Couldn't create the account: ${error.message}`);
  console.log(`\n✓ Admin account created for ${email}.`);
}
const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
console.log(`  Sign in at ${appUrl.includes("localhost") ? "https://pickup-game-day.vercel.app" : appUrl}/login\n`);
