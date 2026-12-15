import type { NextRequest } from "next/server";
import type Stripe from "stripe";
import { json } from "@/lib/billing/request";
import { stripeSetup } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";

/*
 * POST /api/stripe/webhook  (called by Stripe, not by browsers)
 *
 * 1. The signature is verified with STRIPE_WEBHOOK_SECRET, so only Stripe can call this.
 * 2. Test events are refused by the live site, and live events by previews.
 * 3. Nothing in the event is trusted for access: we fetch the subscription from Stripe's API
 *    and store what Stripe reports now.
 */

const HANDLED = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
]);

function subscriptionIdOf(event: Stripe.Event): string | null {
  const obj = event.data.object as unknown as Record<string, unknown>;
  const ref = (v: unknown) => (typeof v === "string" ? v : v && typeof v === "object" && "id" in v ? String((v as { id: unknown }).id) : null);
  if (event.type.startsWith("customer.subscription.")) return ref(obj.id);
  if (event.type === "checkout.session.completed") return ref(obj.subscription);
  if (event.type.startsWith("invoice.")) {
    const parent = obj.parent as { subscription_details?: { subscription?: unknown } } | null | undefined;
    return ref(parent?.subscription_details?.subscription) ?? ref((obj as { subscription?: unknown }).subscription);
  }
  return null;
}

export async function POST(req: NextRequest) {
  const setup = stripeSetup();
  if (!setup.enabled || !setup.webhookSecret) return json({ error: "Webhook not configured." }, 503);

  const signature = req.headers.get("stripe-signature");
  const payload = await req.text();
  let event: Stripe.Event;
  try {
    if (!signature) throw new Error("missing signature");
    event = await setup.stripe.webhooks.constructEventAsync(payload, signature, setup.webhookSecret);
  } catch {
    return json({ error: "Invalid signature." }, 400);
  }
  if (event.livemode !== setup.live) {
    console.error(`[billing] refused ${event.livemode ? "live" : "test"} event ${event.id} on this ${setup.live ? "live" : "test"} site`);
    return json({ error: "Wrong Stripe mode for this site." }, 400);
  }
  if (!HANDLED.has(event.type)) return json({ received: true, ignored: true });

  const subId = subscriptionIdOf(event);
  if (!subId) return json({ received: true, ignored: true });
  try {
    const known = await syncSubscription(setup, subId);
    return json({ received: true, applied: known });
  } catch (err) {
    console.error(`[billing] event ${event.id} failed:`, err instanceof Error ? err.message : err);
    return json({ error: "Temporary problem; Stripe will retry." }, 500);
  }
}
