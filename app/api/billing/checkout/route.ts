import type { NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { json, siteOrigin } from "@/lib/billing/request";
import { stripeSetup } from "@/lib/billing/stripe";
import { billingForUser, customerFor, grantForUser, hasAccess } from "@/lib/billing/sync";

/*
 * POST /api/billing/checkout  { plan: "player" | "pro" }
 * Starts a Stripe Checkout for a monthly subscription. Members who already have a subscription
 * are sent to the billing portal instead (to upgrade, downgrade or cancel), so nobody can end
 * up paying for two subscriptions. The member's level changes only when Stripe confirms payment.
 */

const Body = z.object({ plan: z.enum(["player", "pro"]) });

export async function POST(req: NextRequest) {
  const origin = siteOrigin(req);
  if (!origin) return json({ error: "This request was blocked." }, 403);
  const session = await getSession();
  if (!session) return json({ error: "Log in or create an account first." }, 401);
  const setup = stripeSetup();
  if (!setup.enabled) return json({ error: "Memberships aren't open for payment yet." }, 503);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Choose Player or Pro." }, 400);
  const { plan } = parsed.data;
  const { user } = session;

  const grant = await grantForUser(user.id);
  if (grant && (grant.plan === "pro" || grant.plan === plan)) {
    return json({ error: `This account already has ${grant.plan === "pro" ? "Pro" : "Player"} access from FlightPath, so there's nothing to pay.` }, 409);
  }

  try {
    const existing = await billingForUser(user.id);
    if (existing?.subscriptionId && hasAccess(existing.status)) {
      const portal = await setup.stripe.billingPortal.sessions.create({ customer: existing.customerId, return_url: `${origin}/dashboard` });
      return json({ url: portal.url, portal: true });
    }
    const customer = await customerFor(setup, { id: user.id, email: user.email, name: user.name });
    const checkout = await setup.stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price: setup.prices[plan], quantity: 1 }],
      subscription_data: { metadata: { userId: user.id } },
      success_url: `${origin}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/#membership`,
    });
    if (!checkout.url) throw new Error("no checkout url");
    return json({ url: checkout.url });
  } catch (err) {
    console.error("[billing] checkout failed:", err instanceof Error ? err.message : err);
    return json({ error: "Couldn't start the checkout. Please try again." }, 502);
  }
}
