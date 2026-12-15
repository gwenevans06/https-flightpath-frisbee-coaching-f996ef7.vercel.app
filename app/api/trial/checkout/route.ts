import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { TRIAL, trialSetup } from "@/lib/trial/stripe";

/*
 * POST /api/trial/checkout  (TEMPORARY, class assignment)
 * Starts a Stripe Checkout for the one-time $1 FlightPath Trial Session and returns its link.
 * The amount and product are fixed here on the server; the browser sends nothing.
 */
const headers = { "Cache-Control": "private, no-store" };

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let site = "";
  try {
    if (origin && host && new URL(origin).host === host) site = new URL(origin).origin;
  } catch {}
  if (!site) return NextResponse.json({ error: "This request was blocked." }, { status: 403, headers });

  const setup = trialSetup();
  if (!setup.enabled) return NextResponse.json({ error: "The trial session isn't available right now." }, { status: 503, headers });
  try {
    const session = await setup.stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        setup.priceId
          ? { price: setup.priceId, quantity: 1 }
          : { price_data: { currency: TRIAL.currency, unit_amount: TRIAL.cents, product_data: { name: `${TRIAL.name} (test)` } }, quantity: 1 },
      ],
      metadata: { purpose: "flightpath_trial" },
      success_url: `${site}/trial/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/?trial=cancelled#book`,
    });
    if (!session.url) throw new Error("no url");
    return NextResponse.json({ url: session.url }, { headers });
  } catch (err) {
    console.error("[trial] checkout failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't start the checkout. Please try again." }, { status: 502, headers });
  }
}
