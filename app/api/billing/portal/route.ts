import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { json, siteOrigin } from "@/lib/billing/request";
import { stripeSetup } from "@/lib/billing/stripe";
import { billingForUser } from "@/lib/billing/sync";

/*
 * POST /api/billing/portal
 * Opens Stripe's hosted billing page for the logged-in member only: change plan, cancel,
 * update the card, see invoices. Stripe tells us about any change through the webhook.
 */
export async function POST(req: NextRequest) {
  const origin = siteOrigin(req);
  if (!origin) return json({ error: "This request was blocked." }, 403);
  const session = await getSession();
  if (!session) return json({ error: "Log in first." }, 401);
  const setup = stripeSetup();
  if (!setup.enabled) return json({ error: "Billing isn't available right now." }, 503);

  const row = await billingForUser(session.user.id);
  if (!row || row.livemode !== setup.live) return json({ error: "You don't have a FlightPath subscription yet." }, 404);
  try {
    const portal = await setup.stripe.billingPortal.sessions.create({ customer: row.customerId, return_url: `${origin}/dashboard` });
    return json({ url: portal.url });
  } catch (err) {
    console.error("[billing] portal failed:", err instanceof Error ? err.message : err);
    return json({ error: "Couldn't open the billing page. Please try again." }, 502);
  }
}
