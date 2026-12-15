import type { Metadata } from "next";
import { TRIAL, verifyTrial } from "@/lib/trial/stripe";

export const metadata: Metadata = { title: "Payment confirmation · FlightPath", robots: { index: false } };

/* TEMPORARY: confirmation for the $1 trial session. The payment is checked with Stripe on the server. */
export default async function TrialSuccess({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id } = await searchParams;
  const result = session_id ? await verifyTrial(session_id) : ({ paid: false, reason: "not_found" } as const);

  return (
    <main>
      <section className="authpage trial-confirm">
        <div className="wrap">
          {result.paid ? (
            <>
              <h1>Payment confirmed</h1>
              <div className="notice" role="status">
                <p><strong>Thank you!</strong> Stripe confirmed your payment for the {TRIAL.name}.</p>
              </div>
              <div className="plans">
                <div>
                  <h3>Receipt</h3>
                  <p>{TRIAL.name}</p>
                  <p><strong>{result.amount}</strong> &middot; paid</p>
                  <p className="note">{result.when}</p>
                  <p className="note">Reference: &hellip;{result.reference}{result.live ? "" : " (test mode: no real money)"}</p>
                </div>
                <div>
                  <h3>What happens next</h3>
                  <p>I&rsquo;ll email you at the address you gave Stripe to set up a time.</p>
                </div>
              </div>
            </>
          ) : (
            <>
              <h1>We couldn&rsquo;t confirm a payment</h1>
              <p className="mistake" role="alert">
                {result.reason === "unpaid"
                  ? "Stripe hasn't marked this payment as paid yet. If you completed checkout, refresh this page in a minute."
                  : "This link doesn't match a completed FlightPath trial payment. No charge was confirmed."}
              </p>
            </>
          )}
          <p className="row authactions">
            <a className="btn" href="/">Back to FlightPath</a>
          </p>
        </div>
      </section>
    </main>
  );
}
