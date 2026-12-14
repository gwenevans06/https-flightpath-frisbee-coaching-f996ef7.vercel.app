/*
 * Runs automatically before every build ("prebuild"), locally and on Vercel.
 * Stops the build if a required setting is missing, if a preview would use the
 * production database, or if the database tables haven't been created.
 * Never prints secret values: only names, yes/no, and database names.
 */
import pg from "pg";

const where = process.env.VERCEL_ENV || "local"; // "production" | "preview" | "development" | "local"
const problems = [];
const report = [];

/** Remove accidental surrounding spaces/newlines and matching quote marks from a pasted value. */
export const clean = (v) => (v || "").trim().replace(/^(['"])([\s\S]*)\1$/, "$2").trim();

/** Describe what's wrong with a value WITHOUT revealing it. */
function describe(v) {
  const start = v.slice(0, 11).toLowerCase();
  if (/^value:/i.test(v)) return 'it starts with the word "Value:" (copy only the part after it)';
  if (/^key:/i.test(v)) return 'it starts with the word "Key:" (copy only the connection string)';
  if (/^["'“‘]/.test(v)) return "it starts with a quote mark (remove the quotes)";
  if (/\s/.test(v)) return "it contains spaces or line breaks (it must be one unbroken line)";
  if (start.startsWith("psql")) return 'it starts with "psql" (copy only the part starting with postgresql://)';
  if (!/^postgres/.test(start)) return "it does not start with postgresql://";
  return `it could not be read as a connection string (it is ${v.length} characters long; the correct value is usually 100-200)`;
}

const invalid = new Set();
function parse(name) {
  const raw = clean(process.env[name]);
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Error();
    return u;
  } catch {
    if (!invalid.has(name)) problems.push(`${name} is set but is not a valid postgres connection string: ${describe(raw)}.`);
    invalid.add(name);
    return null;
  }
}
const same = (a, b) => a && b && a.hostname.replace("-pooler", "") === b.hostname.replace("-pooler", "") && a.pathname === b.pathname;

// 1. Session secret
const secret = clean(process.env.BETTER_AUTH_SECRET);
if (!secret) problems.push("BETTER_AUTH_SECRET is missing.");
else if (secret.length < 32) problems.push("BETTER_AUTH_SECRET is too short (needs at least 32 characters).");
report.push(`BETTER_AUTH_SECRET: ${secret ? "set" : "MISSING"}`);

// 2. Which database this build will use
const dbVar = where === "preview" ? "PREVIEW_DATABASE_URL" : "DATABASE_URL";
const db = parse(dbVar);
if (!clean(process.env[dbVar])) problems.push(`${dbVar} is missing.`);
report.push(`${dbVar}: ${db ? `set (database "${db.pathname.slice(1)}")` : invalid.has(dbVar) ? "set but INVALID" : "MISSING"}`);

// 3. Test data must never use the production database
if (where === "preview" && same(db, parse("DATABASE_URL"))) {
  problems.push("PREVIEW_DATABASE_URL points at the same database as production. Previews must use the test database.");
}
if (where === "local" && same(db, parse("PRODUCTION_DATABASE_URL"))) {
  problems.push("DATABASE_URL in .env.local points at the production database. Use the test database locally.");
}

// 4. The database is reachable and the tables exist
if (db && !problems.length) {
  const client = new pg.Client({ connectionString: db.toString(), connectionTimeoutMillis: 15000 });
  try {
    await client.connect();
    const cols = await client.query(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'user'`,
    );
    const names = cols.rows.map((r) => r.column_name);
    if (!names.length) problems.push(`The tables don't exist yet in "${db.pathname.slice(1)}". Run the database setup script.`);
    else if (!names.includes("plan")) problems.push(`The "user" table is missing the plan column. Run the database setup script.`);
    else report.push("Database connection and tables: OK");
  } catch (e) {
    problems.push(`Could not connect to the database (${e.code || "error"}). Check ${dbVar}.`);
  } finally {
    await client.end().catch(() => {});
  }
}

console.log(`\nFlightPath settings check (${where}):\n  ` + report.join("\n  "));
if (problems.length) {
  console.error("\nThe build was stopped because:\n  - " + problems.join("\n  - ") + "\n");
  process.exit(1);
}
console.log("All required settings are present.\n");
