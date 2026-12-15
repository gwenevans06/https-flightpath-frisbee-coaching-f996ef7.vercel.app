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

// 3c. AI form check (Anthropic API key)
const aiKey = clean(process.env.ANTHROPIC_API_KEY);
const aiMock = where === "local" && clean(process.env.AI_TRANSPORT) === "mock";
if (aiMock) {
  report.push("AI form check: local test mode (fake answers, no paid calls; any API key is not used)");
} else {
  if (!aiKey) problems.push("ANTHROPIC_API_KEY (for the AI form check) is missing.");
  else if (!aiKey.startsWith("sk-ant-")) problems.push(`ANTHROPIC_API_KEY doesn't look like an Anthropic API key (it should start with "sk-ant-"; this one is ${aiKey.length} characters).`);
  report.push(`ANTHROPIC_API_KEY: ${aiKey ? "set" : "MISSING"}`);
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
    else {
      const fc = await client.query(`select to_regclass('public.form_check') as t`);
      if (!fc.rows[0].t) problems.push(`The form_check table doesn't exist yet in "${db.pathname.slice(1)}". Run the database setup script.`);
      else report.push("Database connection and tables: OK");
    }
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

// 6. Anthropic accepts the API key (a free model lookup; no AI request is made, nothing is billed)
if (aiKey && !aiMock && !problems.length) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  try {
    await new Anthropic({ apiKey: aiKey, timeout: 15000, maxRetries: 1 }).models.retrieve("claude-opus-5-5");
    report.push("AI key (Anthropic): OK");
  } catch (e) {
    problems.push(
      e instanceof Anthropic.AuthenticationError
        ? "Anthropic rejected ANTHROPIC_API_KEY. Check it was copied completely and hasn't been deleted."
        : e instanceof Anthropic.NotFoundError
          ? "This Anthropic account can't use the AI model FlightPath needs."
          : `Could not reach Anthropic to check the key (${(e && e.status) || "connection error"}).`,
    );
  }
}

// 7. TEMPORARY $1 trial session (class assignment). Live key + live $1 price only on the live
//    site; test keys only on previews and this computer. Free lookups only; nothing is charged.
{
  const trialKey = clean(process.env.STRIPE_TRIAL_SECRET_KEY) || (where === "production" ? "" : clean(process.env.STRIPE_SECRET_KEY));
  const trialPrice = clean(process.env.STRIPE_TRIAL_PRICE_ID);
  const kind = /^(sk|rk)_live_/.test(trialKey) ? "live" : /^(sk|rk)_test_/.test(trialKey) ? "test" : trialKey ? "unknown" : "none";
  let on = false;
  if (where === "production") {
    if (kind === "test") problems.push("STRIPE_TRIAL_SECRET_KEY on the live site is a TEST key. The live site needs the live key (sk_live_ or rk_live_).");
    else if (kind === "unknown") problems.push("STRIPE_TRIAL_SECRET_KEY doesn't look like a Stripe secret or restricted key.");
    else if (kind === "live" && !trialPrice) problems.push("STRIPE_TRIAL_PRICE_ID (the live $1 price ID) is missing.");
    else if (kind === "live" && !trialPrice.startsWith("price_")) problems.push(`STRIPE_TRIAL_PRICE_ID should start with "price_" (not "prod_"; this one starts with "${trialPrice.slice(0, 5)}").`);
    else if (kind === "live") on = true;
    if (kind === "none" && trialPrice) problems.push("STRIPE_TRIAL_PRICE_ID is set but STRIPE_TRIAL_SECRET_KEY is missing.");
  } else {
    if (kind === "live") problems.push("A LIVE Stripe key is set for a preview or local copy. Live keys belong only in Production.");
    else if (kind === "test") on = true;
  }
  report.push(`$1 trial checkout: ${on ? `on (${kind} mode)` : "off"}`);
  if (on && !problems.length && (kind === "live" || trialPrice)) {
    const { default: Stripe } = await import("stripe");
    const api = where === "local" && clean(process.env.STRIPE_API_BASE) ? new URL(clean(process.env.STRIPE_API_BASE)) : null;
    const stripe = new Stripe(trialKey, { timeout: 15000, maxNetworkRetries: 1, ...(api ? { host: api.hostname, port: Number(api.port), protocol: api.protocol.replace(":", "") } : {}) });
    try {
      const p = await stripe.prices.retrieve(trialPrice);
      if (p.livemode !== (kind === "live")) problems.push(`The trial price is a ${p.livemode ? "live" : "test"}-mode price but the key is ${kind} mode. Copy the price ID with the same mode as the key.`);
      if (!p.active) problems.push("The trial price is archived in Stripe.");
      if (p.type !== "one_time") problems.push("The trial price must be a one-time price, not recurring.");
      if (p.currency !== "usd" || p.unit_amount !== 100) problems.push(`The trial price should be $1.00 USD (Stripe has ${p.unit_amount != null ? (p.unit_amount / 100).toFixed(2) : "?"} ${String(p.currency).toUpperCase()}).`);
      if (!problems.length) report.push(`$1 trial price (${kind} mode): OK`);
    } catch (e) {
      problems.push(
        e && e.type === "StripeAuthenticationError"
          ? "Stripe rejected STRIPE_TRIAL_SECRET_KEY. Check it was copied completely."
          : e && e.type === "StripePermissionError"
            ? "STRIPE_TRIAL_SECRET_KEY is a restricted key without permission to read Prices. Give it Prices: Read."
            : e && e.code === "resource_missing"
              ? "Stripe can't find STRIPE_TRIAL_PRICE_ID with this key. Check both are from live mode (Test mode switch off)."
              : `Could not reach Stripe to check the trial price (${(e && (e.statusCode || e.code)) || "connection error"}).`,
      );
    }
  }
}

console.log(`\nFlightPath settings check (${where}):\n  ` + report.join("\n  "));
if (problems.length) {
  console.error("\nThe build was stopped because:\n  - " + problems.join("\n  - ") + "\n");
  process.exit(1);
}
console.log("All required settings are present.\n");
