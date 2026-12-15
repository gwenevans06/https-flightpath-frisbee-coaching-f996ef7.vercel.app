import "server-only";
import Stripe from "stripe";
import type { PaidPlan } from "./plans";

/*
 * Stripe connection and the safety rules that keep test and real money apart.
 *
 *   Previews and your computer: only Stripe TEST keys (sk_test_...) are accepted.
 *   The live website: only LIVE keys (sk_live_...), and only once STRIPE_LIVE_PAYMENTS is set
 *   to "enabled". Until then payments are switched off on the live site.
 *
 * So a test key can never take payments on the live site, and the live site never accepts test
 * events (see the livemode check in the webhook). Previews also use the separate test database,
 * so test checkouts can only change test accounts.
 */

const clean = (v?: string) => (v ?? "").trim().replace(/^(['"])([\s\S]*)\1$/, "$2").trim();
const ON_PRODUCTION = process.env.VERCEL_ENV === "production";

/** Local automated tests only: a fake Stripe server on this computer. Never on Vercel. */
const LOCAL_API = !process.env.VERCEL_ENV ? clean(process.env.STRIPE_API_BASE) : "";

export type StripeSetup =
  | { enabled: true; stripe: Stripe; live: boolean; prices: Record<PaidPlan, string>; webhookSecret: string }
  | { enabled: false; reason: string };

let cached: StripeSetup | undefined;

export function stripeSetup(): StripeSetup {
  if (cached) return cached;
  const key = clean(process.env.STRIPE_SECRET_KEY);
  const prices = { player: clean(process.env.STRIPE_PRICE_PLAYER), pro: clean(process.env.STRIPE_PRICE_PRO) };
  const webhookSecret = clean(process.env.STRIPE_WEBHOOK_SECRET);
  const live = /^(sk|rk)_live_/.test(key);
  const test = /^(sk|rk)_test_/.test(key);

  let reason = "";
  if (!key) reason = "Stripe isn't set up";
  else if (ON_PRODUCTION && !live) reason = "the live site only accepts a live Stripe key";
  else if (ON_PRODUCTION && clean(process.env.STRIPE_LIVE_PAYMENTS) !== "enabled") reason = "real payments are not switched on";
  else if (!ON_PRODUCTION && !test) reason = "previews and local copies only accept a Stripe test key";
  else if (!prices.player.startsWith("price_") || !prices.pro.startsWith("price_")) reason = "the Stripe price IDs are missing";
  if (reason) return (cached = { enabled: false, reason });

  const api = LOCAL_API ? new URL(LOCAL_API) : null;
  const stripe = new Stripe(key, {
    maxNetworkRetries: 2,
    timeout: 20_000,
    appInfo: { name: "FlightPath" },
    ...(api ? { host: api.hostname, port: Number(api.port), protocol: api.protocol.replace(":", "") as "http" | "https" } : {}),
  });
  return (cached = { enabled: true, stripe, live, prices, webhookSecret });
}

export function planForPrice(setup: Extract<StripeSetup, { enabled: true }>, priceId: string | undefined): PaidPlan | null {
  if (priceId === setup.prices.player) return "player";
  if (priceId === setup.prices.pro) return "pro";
  return null;
}
