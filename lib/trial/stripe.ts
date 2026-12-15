import "server-only";
import Stripe from "stripe";

/*
 * TEMPORARY: the one-time $1 "FlightPath Trial Session" payment (class assignment).
 * Completely separate from the Player/Pro subscriptions, which stay off on the live site.
 *
 *   Live site: STRIPE_TRIAL_SECRET_KEY must be a LIVE key (sk_live_ or rk_live_) and
 *              STRIPE_TRIAL_PRICE_ID the live $1 price. Real money.
 *   Previews / this computer: only TEST keys are accepted (STRIPE_TRIAL_SECRET_KEY, or the
 *              existing STRIPE_SECRET_KEY test key), with a $1 test price made on the fly.
 * Secret keys are only read here, on the server.
 */

export const TRIAL = { name: "FlightPath Trial Session", cents: 100, currency: "usd" } as const;

const clean = (v?: string) => (v ?? "").trim().replace(/^(['"])([\s\S]*)\1$/, "$2").trim();
const ON_PRODUCTION = process.env.VERCEL_ENV === "production";
const LOCAL_API = !process.env.VERCEL_ENV ? clean(process.env.STRIPE_API_BASE) : "";

export type TrialSetup = { enabled: true; stripe: Stripe; live: boolean; priceId: string | null } | { enabled: false };

let cached: TrialSetup | undefined;

export function trialSetup(): TrialSetup {
  if (cached) return cached;
  const key = clean(process.env.STRIPE_TRIAL_SECRET_KEY) || (ON_PRODUCTION ? "" : clean(process.env.STRIPE_SECRET_KEY));
  const live = /^(sk|rk)_live_/.test(key);
  const test = /^(sk|rk)_test_/.test(key);
  const priceId = clean(process.env.STRIPE_TRIAL_PRICE_ID);
  const ok = ON_PRODUCTION ? live && priceId.startsWith("price_") : test;
  if (!ok) return (cached = { enabled: false });
  const api = LOCAL_API ? new URL(LOCAL_API) : null;
  const stripe = new Stripe(key, {
    maxNetworkRetries: 2,
    timeout: 20_000,
    appInfo: { name: "FlightPath" },
    ...(api ? { host: api.hostname, port: Number(api.port), protocol: api.protocol.replace(":", "") as "http" | "https" } : {}),
  });
  return (cached = { enabled: true, stripe, live, priceId: ON_PRODUCTION ? priceId : priceId.startsWith("price_") ? priceId : null });
}

export type TrialResult =
  | { paid: true; amount: string; when: string; reference: string; live: boolean }
  | { paid: false; reason: "not_found" | "unpaid" | "mismatch" | "off" };

/** Asks Stripe (never the browser) whether this checkout was paid, for this product, in this mode. */
export async function verifyTrial(sessionId: string): Promise<TrialResult> {
  const setup = trialSetup();
  if (!setup.enabled) return { paid: false, reason: "off" };
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(sessionId)) return { paid: false, reason: "not_found" };
  let s: Stripe.Checkout.Session;
  try {
    s = await setup.stripe.checkout.sessions.retrieve(sessionId, { expand: ["line_items"] });
  } catch {
    return { paid: false, reason: "not_found" };
  }
  const item = s.line_items?.data[0];
  const right =
    s.mode === "payment" &&
    s.livemode === setup.live &&
    s.metadata?.purpose === "flightpath_trial" &&
    s.amount_total === TRIAL.cents &&
    s.currency === TRIAL.currency &&
    (!setup.priceId || item?.price?.id === setup.priceId);
  if (!right) return { paid: false, reason: "mismatch" };
  if (s.status !== "complete" || s.payment_status !== "paid") return { paid: false, reason: "unpaid" };
  return {
    paid: true,
    amount: `$${(s.amount_total! / 100).toFixed(2)} ${s.currency!.toUpperCase()}`,
    when: new Date(s.created * 1000).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "America/New_York" }) + " ET",
    reference: s.id.slice(-10),
    live: s.livemode,
  };
}
