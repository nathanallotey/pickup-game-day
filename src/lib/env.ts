import "server-only";
import { z } from "zod";

/**
 * Server-side environment, validated per feature on first use, so a missing
 * Resend key doesn't break RSVPs and vice versa. Browser code uses
 * `src/lib/public-env.ts`.
 */
function loader<T extends z.ZodType>(name: string, schema: T): () => z.infer<T> {
  let cached: z.infer<T> | undefined;
  return () => {
    if (cached !== undefined) return cached;
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const keys = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
      throw new Error(`${name}: invalid or missing environment variables: ${keys}. See .env.example.`);
    }
    cached = parsed.data;
    return cached;
  };
}

const emailList = z
  .string()
  .min(3)
  .transform((value) =>
    value
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );

export const appEnv = loader(
  "App",
  z.object({
    NEXT_PUBLIC_APP_URL: z.url(),
    ADMIN_EMAILS: emailList,
    DEVICE_COOKIE_SECRET: z.string().min(32),
  }),
);

export const dbEnv = loader(
  "Database",
  z.object({
    DATABASE_URL: z.string().startsWith("postgres"),
    /** Local PGlite runs one session, so `npm run dev:local` sets this to 1. */
    DB_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  }),
);

export const supabaseEnv = loader(
  "Supabase",
  z.object({
    NEXT_PUBLIC_SUPABASE_URL: z.url(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  }),
);

export const emailEnv = loader(
  "Email",
  z.object({
    RESEND_API_KEY: z.string().startsWith("re_"),
    EMAIL_FROM: z.string().min(3),
  }),
);
