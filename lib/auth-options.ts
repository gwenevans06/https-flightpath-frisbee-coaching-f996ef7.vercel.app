/*
 * Shared Better Auth settings. Used by the website (lib/auth.ts) and by the
 * database setup script (scripts/db-setup.ts).
 *
 * Secrets are NOT stored here. They come from environment variables:
 *   DATABASE_URL        – Neon Postgres connection string
 *   BETTER_AUTH_SECRET  – random string used to sign session cookies
 * Locally these live in .env.local (never committed). On Vercel they are set
 * in Project Settings → Environment Variables.
 */
import type { BetterAuthOptions } from "better-auth";
import pg from "pg";
import { resetPasswordEmail, sendEmail, verificationEmail } from "./email.ts";
const { Pool } = pg;

const PRODUCTION_HOST = "flightpath-frisbee-coaching-f996ef7.vercel.app";
// Vercel preview links for this project look like
// flightpath-frisbee-coaching-f996ef71a9-git-<branch>-flight-path.vercel.app
const PREVIEW_HOSTS = "flightpath-frisbee-coaching-f996ef71a9-*-flight-path.vercel.app";

/**
 * Which database to use. Test data is kept away from production:
 *   - Vercel preview links  → PREVIEW_DATABASE_URL (the separate flightpath_test database)
 *   - your computer         → DATABASE_URL in .env.local (also flightpath_test)
 *   - the live website      → DATABASE_URL set by Vercel's Neon integration (production)
 * The setup script can target production explicitly with DB_TARGET=production.
 */
export function databaseUrl() {
  const raw =
    process.env.DB_TARGET === "production"
      ? process.env.PRODUCTION_DATABASE_URL
      : process.env.VERCEL_ENV === "preview"
        ? process.env.PREVIEW_DATABASE_URL
        : process.env.DATABASE_URL;
  // Ignore accidental spaces or quote marks around a pasted value.
  const cleaned = raw?.trim().replace(/^(['"])([\s\S]*)\1$/, "$2").trim();
  if (!cleaned) return undefined;
  // Keep today's strict TLS behavior explicit (silences a pg deprecation warning).
  const url = new URL(cleaned);
  if (url.searchParams.get("sslmode") === "require") url.searchParams.set("sslmode", "verify-full");
  return url.toString();
}

// Reuse one connection pool per server instance (important on Vercel and during hot reloads).
const globalForDb = globalThis as unknown as { flightpathPool?: pg.Pool };
export const pool =
  globalForDb.flightpathPool ??
  new Pool({
    connectionString: databaseUrl(),
    max: 5,
  });
globalForDb.flightpathPool = pool;

/**
 * The live website. The public Pro demo account only exists in the TEST environment
 * (your computer and Vercel previews), never in production.
 */
export const IS_PRODUCTION = process.env.VERCEL_ENV === "production" || process.env.DB_TARGET === "production";
export const DEMO_ENABLED = !IS_PRODUCTION;

/** Membership levels, matching the site's Visitor / Player / Pro tiers. */
export const PLANS = ["visitor", "player", "pro"] as const;
export type Plan = (typeof PLANS)[number];

export const DEMO_ACCOUNT = {
  name: "Demo Player",
  email: "demo@demo.com",
  password: "password123!",
  plan: "pro" as Plan, // full paid access
};

export const authOptions = {
  appName: "FlightPath",
  database: pool,
  user: {
    additionalFields: {
      // Set by the server only (input: false), so nobody can give themselves Pro at sign-up.
      // Stripe checkout will update it in a later feature.
      plan: { type: "string", required: false, defaultValue: "visitor", input: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // On the live site, nobody may register the demo email address.
        before: async (user) => (IS_PRODUCTION && user.email.toLowerCase() === DEMO_ACCOUNT.email ? false : undefined),
      },
    },
  },
  baseURL: {
    allowedHosts: ["localhost:3000", PRODUCTION_HOST, PREVIEW_HOSTS],
    fallback: "https://" + PRODUCTION_HOST,
  },
  trustedOrigins: ["http://localhost:3000", "https://" + PRODUCTION_HOST, "https://" + PREVIEW_HOSTS],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // New accounts must confirm their email before they can log in.
    // (The test-only demo account is created already verified.)
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail(resetPasswordEmail(user.email, user.name, url));
    },
    resetPasswordTokenExpiresIn: 60 * 60, // 1 hour, single use
    revokeSessionsOnPasswordReset: true, // a reset logs the account out everywhere
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true, // trying to log in while unverified sends a fresh link
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60, // 1 hour
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail(verificationEmail(user.email, user.name, url));
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh the session once a day while in use
  },
} satisfies BetterAuthOptions;

