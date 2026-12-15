/*
 * Creates/updates the database tables Better Auth needs, then creates the demo account.
 * Safe to run more than once.
 *
 * Run with:  npm run db:setup              → TEST database (DATABASE_URL in .env.local)
 *            npm run db:setup:production   → PRODUCTION database (PRODUCTION_DATABASE_URL)
 */
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { authOptions, databaseUrl, DEMO_ACCOUNT, DEMO_ENABLED, pool } from "../lib/auth-options.ts";
import { FORM_CHECK_TABLE_SQL } from "../lib/form-check/sql.ts";

async function main() {
  const url = databaseUrl();
  if (!url) throw new Error("The database connection string is missing from .env.local.");
  const target = process.env.DB_TARGET === "production" ? "PRODUCTION" : "TEST";
  console.log(`Setting up the ${target} database "${new URL(url).pathname.slice(1)}"`);

  // 1. Tables
  const migrations = await getMigrations(authOptions);
  const pending = [...migrations.toBeCreated, ...migrations.toBeAdded];
  if (pending.length) {
    console.log("Creating/updating tables: " + [...new Set(pending.map((t) => t.table))].join(", "));
    await migrations.runMigrations();
  } else {
    console.log("Account tables are already up to date.");
  }
  // FlightPath's own table for saved AI form checks (written feedback only, no images).
  await pool.query(FORM_CHECK_TABLE_SQL);
  console.log("Form check table is ready.");

  // 2. Demo account: TEST environment only. Never created in production.
  if (!DEMO_ENABLED) {
    const found = await pool.query('select 1 from "user" where email = $1', [DEMO_ACCOUNT.email]);
    console.log(
      found.rowCount
        ? "WARNING: a demo account exists in PRODUCTION. It was not changed; tell Claude so it can be reviewed."
        : "Skipping the demo account (it only exists in the test environment).",
    );
    return;
  }
  // Always verified, password always reset to the known demo password.
  // Don't email the demo address: the demo account is marked verified below.
  const auth = betterAuth({ ...authOptions, emailVerification: { ...authOptions.emailVerification, sendOnSignUp: false } });
  const ctx = await auth.$context;
  const { email, password, name } = DEMO_ACCOUNT;
  const existing = await pool.query<{ id: string }>('select id from "user" where email = $1', [email]);
  if (existing.rowCount === 0) {
    await auth.api.signUpEmail({ body: { name, email, password } });
    console.log("Created demo account " + email);
  } else {
    const hash = await ctx.password.hash(password);
    await pool.query(`update "account" set password = $1 where "userId" = $2 and "providerId" = 'credential'`, [
      hash,
      existing.rows[0].id,
    ]);
    console.log("Demo account already existed; password reset to the demo password.");
  }
  await pool.query('update "user" set "emailVerified" = true, plan = $2 where email = $1', [email, DEMO_ACCOUNT.plan]);
  console.log(`Demo account is email-verified and has the "${DEMO_ACCOUNT.plan}" plan (full paid access).`);
}

main()
  .then(() => pool.end())
  .catch(async (err) => {
    console.error("Database setup failed:", err instanceof Error ? err.message : err);
    await pool.end();
    process.exit(1);
  });
