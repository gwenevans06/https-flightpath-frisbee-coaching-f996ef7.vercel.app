/*
 * Runs automatically before every build ("prebuild"), locally and on Vercel.
 * Stops the build if a required setting is missing, if a preview would use the
 * production database, or if the database tables haven't been created.
 * Never prints secret values: only names, yes/no, and database names.
 */
import pg from "pg";
import nodemailer from "nodemailer";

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

// 3b. Email sending (verification + password reset)
const smtpUser = clean(process.env.SMTP_USER);
const smtpPass = clean(process.env.SMTP_PASSWORD).replace(/\s+/g, "");
const outbox = where === "local" && clean(process.env.EMAIL_TRANSPORT) === "outbox";
if (outbox) {
  report.push("Email: local test mode (emails saved to .outbox, not sent)");
} else {
  if (!smtpUser) problems.push("SMTP_USER (the FlightPath Gmail address) is missing.");
  else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(smtpUser)) problems.push("SMTP_USER is not a valid email address.");
  if (!smtpPass) problems.push("SMTP_PASSWORD (the Gmail app password) is missing.");
  else if ((process.env.SMTP_HOST || "smtp.gmail.com") === "smtp.gmail.com" && !/^[a-z]{16}$/i.test(smtpPass))
    problems.push(`SMTP_PASSWORD doesn't look like a Gmail app password (it should be 16 letters; this one is ${smtpPass.length} characters). Use an app password, not the account's normal password.`);
  report.push(`SMTP_USER: ${smtpUser ? "set" : "MISSING"} | SMTP_PASSWORD: ${smtpPass ? "set" : "MISSING"}`);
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

// 5. Gmail accepts the login (no email is sent)
if (!outbox && smtpUser && smtpPass && !problems.length) {
  const port = Number(process.env.SMTP_PORT || 465);
  const t = nodemailer.createTransport({ host: process.env.SMTP_HOST || "smtp.gmail.com", port, secure: port === 465, auth: { user: smtpUser, pass: smtpPass }, connectionTimeout: 15000 });
  try {
    await t.verify();
    report.push("Email login (Gmail): OK");
  } catch (e) {
    problems.push(
      e && e.code === "EAUTH"
        ? "Gmail rejected the email login. Check SMTP_USER and that SMTP_PASSWORD is a current app password for that account."
        : `Could not reach the email server (${(e && e.code) || "error"}).`,
    );
  } finally {
    t.close();
  }
}

console.log(`\nFlightPath settings check (${where}):\n  ` + report.join("\n  "));
if (problems.length) {
  console.error("\nThe build was stopped because:\n  - " + problems.join("\n  - ") + "\n");
  process.exit(1);
}
console.log("All required settings are present.\n");
