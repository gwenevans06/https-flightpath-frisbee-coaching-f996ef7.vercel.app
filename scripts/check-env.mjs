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

// 3d. Stripe payments. Test keys only on previews and this computer; the live site only ever
//     takes a LIVE key, and only once STRIPE_LIVE_PAYMENTS is "enabled". A test key on the live
//     site stops the build, so test payments can never give production memberships.
const stripeKey = clean(process.env.STRIPE_SECRET_KEY);
const stripePrices = { player: clean(process.env.STRIPE_PRICE_PLAYER), pro: clean(process.env.STRIPE_PRICE_PRO) };
const stripeHook = clean(process.env.STRIPE_WEBHOOK_SECRET);
const stripeLocalApi = where === "local" ? clean(process.env.STRIPE_API_BASE) : "";
const keyKind = /^(sk|rk)_live_/.test(stripeKey) ? "live" : /^(sk|rk)_test_/.test(stripeKey) ? "test" : stripeKey ? "unknown" : "none";
let stripeOn = false;
if (where === "production") {
  if (keyKind === "test") problems.push("STRIPE_SECRET_KEY on the live site is a TEST key. Remove it from Production: test payments must never give real memberships.");
  else if (keyKind === "unknown") problems.push("STRIPE_SECRET_KEY doesn't look like a Stripe secret key.");
  else if (keyKind === "live" && clean(process.env.STRIPE_LIVE_PAYMENTS) === "enabled") stripeOn = true;
  report.push(`Stripe payments: ${stripeOn ? "LIVE (real money)" : "off on the live site (no live key, or not switched on)"}`);
} else {
  if (keyKind === "live") problems.push("STRIPE_SECRET_KEY is a LIVE key. Previews and local copies may only use a Stripe test key (sk_test_...).");
  else if (keyKind === "unknown") problems.push(`STRIPE_SECRET_KEY doesn't look like a Stripe test secret key (it should start with "sk_test_"; this one is ${stripeKey.length} characters).`);
  else if (keyKind === "test") stripeOn = true;
  else if (where === "preview") problems.push("STRIPE_SECRET_KEY (Stripe test secret key) is missing for previews.");
  report.push(`STRIPE_SECRET_KEY: ${keyKind === "none" ? "MISSING" : keyKind === "test" ? "set (test mode)" : "set"}`);
}
if (stripeOn) {
  for (const [plan, id] of Object.entries(stripePrices)) {
    const name = plan === "pro" ? "STRIPE_PRICE_PRO" : "STRIPE_PRICE_PLAYER";
    if (!id) problems.push(`${name} (the Stripe price ID for ${plan === "pro" ? "Pro" : "Player"}) is missing.`);
    else if (!id.startsWith("price_")) problems.push(`${name} should be a price ID starting with "price_" (not a product ID "prod_..."; this one starts with "${id.slice(0, 5)}").`);
  }
  // The webhook secret can only be created once the site's address exists, so a missing one
  // doesn't stop the build: Stripe notifications are refused (503) until it is added.
  if (stripeHook && !stripeHook.startsWith("whsec_")) problems.push('STRIPE_WEBHOOK_SECRET should start with "whsec_".');
  report.push(`Stripe prices: ${stripePrices.player && stripePrices.pro ? "set" : "MISSING"}`);
  if (where === "preview" && !stripeHook) problems.push("STRIPE_WEBHOOK_SECRET (the webhook signing secret, whsec_...) is missing for previews.");
  report.push(`STRIPE_WEBHOOK_SECRET: ${stripeHook ? "set" : "not set yet (Stripe notifications are switched off until it is added)"}`);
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
      const bt = await client.query(`select to_regclass('public.billing') as b, to_regclass('public.access_grant') as g`);
      if (!fc.rows[0].t) problems.push(`The form_check table doesn't exist yet in "${db.pathname.slice(1)}". Run the database setup script.`);
      else if (!bt.rows[0].b || !bt.rows[0].g) problems.push(`The billing tables don't exist yet in "${db.pathname.slice(1)}". Run the database setup script.`);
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

// 7. Stripe accepts the key and both prices are right (free lookups; nothing is charged)
if (stripeOn && !problems.length) {
  const { default: Stripe } = await import("stripe");
  const api = stripeLocalApi ? new URL(stripeLocalApi) : null;
  const stripe = new Stripe(stripeKey, { timeout: 15000, maxNetworkRetries: 1, ...(api ? { host: api.hostname, port: Number(api.port), protocol: api.protocol.replace(":", "") } : {}) });
  const expected = { player: 999, pro: 1999 };
  try {
    for (const [plan, id] of Object.entries(stripePrices)) {
      const label = plan === "pro" ? "Pro" : "Player";
      const price = await stripe.prices.retrieve(id);
      if (price.livemode !== (keyKind === "live")) problems.push(`The ${label} price is from the other Stripe mode (test vs live). Copy it again with the Test mode switch on.`);
      if (!price.active) problems.push(`The ${label} price is archived in Stripe.`);
      if (price.type !== "recurring" || price.recurring?.interval !== "month" || price.recurring?.interval_count !== 1) problems.push(`The ${label} price isn't a monthly recurring price.`);
      if (price.currency !== "usd" || price.unit_amount !== expected[plan]) problems.push(`The ${label} price should be $${(expected[plan] / 100).toFixed(2)} USD a month (Stripe has ${price.unit_amount != null ? (price.unit_amount / 100).toFixed(2) : "?"} ${String(price.currency).toUpperCase()}).`);
    }
    if (stripePrices.player === stripePrices.pro) problems.push("STRIPE_PRICE_PLAYER and STRIPE_PRICE_PRO are the same price.");
    if (!problems.length) report.push(`Stripe (${keyKind} mode) key and prices: OK`);

    // Previews: Stripe must have an enabled webhook pointing at this project's preview address,
    // listening for every event FlightPath needs, and carrying the right Vercel bypass code
    // (compared here, never printed).
    if (where === "preview" && !problems.length) {
      const NEEDED = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "customer.subscription.paused", "customer.subscription.resumed", "invoice.paid", "invoice.payment_failed"];
      const isPreviewHook = (u) => { try { const x = new URL(u); return x.protocol === "https:" && /^flightpath-frisbee-coaching-f996ef71a9-.+-flight-path\.vercel\.app$/.test(x.hostname) && x.pathname === "/api/stripe/webhook"; } catch { return false; } };
      const hooks = (await stripe.webhookEndpoints.list({ limit: 100 })).data.filter((h) => isPreviewHook(h.url) && h.livemode === false);
      const bypass = clean(process.env.VERCEL_AUTOMATION_BYPASS_SECRET);
      if (!hooks.length) problems.push("Stripe has no test-mode webhook pointing at the preview address (…/api/stripe/webhook). Check the Endpoint URL in Stripe → Developers → Webhooks.");
      for (const h of hooks) {
        const name = `Stripe webhook for ${new URL(h.url).hostname}`;
        if (h.status !== "enabled") problems.push(`${name} is disabled in Stripe.`);
        const missing = h.enabled_events.includes("*") ? [] : NEEDED.filter((e) => !h.enabled_events.includes(e));
        if (missing.length) problems.push(`${name} is missing these events: ${missing.join(", ")}.`);
        const code = new URL(h.url).searchParams.get("x-vercel-protection-bypass");
        if (!code) problems.push(`${name} has no x-vercel-protection-bypass code, so Vercel's preview login will block Stripe.`);
        else if (bypass && code !== bypass) problems.push(`${name} has a Vercel bypass code that doesn't match the one in Vercel (Settings → Deployment Protection). Copy it again.`);
        if (!missing.length && code && (!bypass || code === bypass) && h.status === "enabled") report.push(`Stripe webhook for the preview: OK (enabled, all ${NEEDED.length} events, bypass code ${bypass ? "matches" : "present"})`);
      }
    }
  } catch (e) {
    problems.push(
      e && e.type === "StripeAuthenticationError"
        ? "Stripe rejected STRIPE_SECRET_KEY. Check it was copied completely (Developers → API keys, Test mode)."
        : e && e.code === "resource_missing"
          ? "Stripe can't find one of the price IDs. Check STRIPE_PRICE_PLAYER and STRIPE_PRICE_PRO were copied with Test mode on."
          : `Could not reach Stripe to check the settings (${(e && (e.statusCode || e.code)) || "connection error"}).`,
    );
  }
}

console.log(`\nFlightPath settings check (${where}):\n  ` + report.join("\n  "));
if (problems.length) {
  console.error("\nThe build was stopped because:\n  - " + problems.join("\n  - ") + "\n");
  process.exit(1);
}
console.log("All required settings are present.\n");
