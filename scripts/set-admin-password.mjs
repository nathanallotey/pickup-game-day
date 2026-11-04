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

// One reader for every question, with a queue so no line is lost. In a real
// terminal readline echoes keystrokes through _writeToOutput, which we silence
// while a hidden question is open; piped input is never echoed.
const isTerminal = Boolean(process.stdin.isTTY);
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: isTerminal });
let hideTyping = false;
const writeToOutput = rl._writeToOutput.bind(rl);
rl._writeToOutput = (text) => {
  if (!hideTyping) writeToOutput(text);
};
const lines = [];
const waiting = [];
rl.on("line", (line) => (waiting.length ? waiting.shift()(line) : lines.push(line)));
rl.on("close", () => {
  while (waiting.length) waiting.shift()("");
});
const nextLine = () => (lines.length ? Promise.resolve(lines.shift()) : new Promise((resolve) => waiting.push(resolve)));

/** Ask a question; with `hidden`, nothing typed is echoed. */
async function ask(question, { hidden = false } = {}) {
  process.stdout.write(question);
  hideTyping = hidden;
  const answer = await nextLine();
  hideTyping = false;
  if (hidden || !isTerminal) process.stdout.write("\n");
  return answer;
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

rl.close();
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
