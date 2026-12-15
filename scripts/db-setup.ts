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
import { BILLING_TABLES_SQL } from "../lib/billing/sql.ts";
import { recomputePlan } from "../lib/billing/access.ts";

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
  // Stripe subscriptions, and access given by FlightPath (demo / grader) kept separate from payments.
  await pool.query(BILLING_TABLES_SQL);
  console.log("Billing tables are ready.");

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
  const { rows } = await pool.query<{ id: string }>('update "user" set "emailVerified" = true where email = $1 returning id', [email]);
  // Full access comes from a FlightPath access grant, not from Stripe, so it can't be lost to billing changes.
  await pool.query(
    `insert into access_grant ("userId", plan, reason) values ($1, $2, 'demo account (test environment only)')
     on conflict ("userId") do update set plan = excluded.plan, reason = excluded.reason, "expiresAt" = null`,
    [rows[0].id, DEMO_ACCOUNT.plan],
  );
  await recomputePlan(pool, rows[0].id);
  console.log(`Demo account is email-verified and has the "${DEMO_ACCOUNT.plan}" plan (full paid access).`);
}

main()
  .then(() => pool.end())
  .catch(async (err) => {
    console.error("Database setup failed:", err instanceof Error ? err.message : err);
    await pool.end();
    process.exit(1);
  });
