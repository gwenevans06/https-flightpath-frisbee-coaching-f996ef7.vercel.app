import type { Metadata } from "next";
import FormCheckResult, { formatWhen } from "@/components/FormCheckResult";
import LogoutButton from "@/components/LogoutButton";
import { requireSession } from "@/lib/auth";
import { PLANS, type Plan } from "@/lib/auth-options";
import { getUsage, listForUser } from "@/lib/form-check/store";
import { SHOT_LABEL } from "@/lib/form-check/schema";
import { ManageBillingButton } from "@/components/PlanButton";
import { PLAN_INFO } from "@/lib/billing/plans";
import { stripeSetup } from "@/lib/billing/stripe";
import { billingForUser, confirmCheckout, grantForUser, hasAccess } from "@/lib/billing/sync";
import { getSession } from "@/lib/auth";

const PLAN_LABEL: Record<Plan, string> = { visitor: "Visitor", player: "Player", pro: "Pro" };

export const metadata: Metadata = { title: "Dashboard · FlightPath" };

const fmtDate = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ checkout?: string; session_id?: string }> }) {
  // Server-side check: visitors who aren't logged in are sent to /login.
  let { user } = await requireSession();
  const params = await searchParams;
  const setup = stripeSetup();

  // Returning from Stripe Checkout: confirm with Stripe (not the browser) and update right away,
  // in case Stripe's notification hasn't arrived yet. Only works for this member's own checkout.
  let checkoutNote = "";
  if (params.checkout === "success" && params.session_id && setup.enabled) {
    const ok = await confirmCheckout(setup, user.id, params.session_id).catch(() => false);
    if (ok) user = (await getSession())?.user ?? user;
    checkoutNote = ok ? "Payment received. Welcome to your new membership!" : "Thanks! Your payment is being confirmed; refresh in a minute if your membership hasn't changed yet.";
  }

  const plan: Plan = PLANS.includes(user.plan as Plan) ? (user.plan as Plan) : "visitor";
  const paid = plan !== "visitor";
  const [checks, usage] = paid ? await Promise.all([listForUser(user.id), getUsage(user.id, plan)]) : [[], null];
  const since = fmtDate(user.createdAt);
  const [billing, grant] = await Promise.all([billingForUser(user.id), grantForUser(user.id)]);
  const subscribed = !!billing?.subscriptionId && hasAccess(billing.status);
  const canManage = setup.enabled && !!billing?.subscriptionId && billing.livemode === setup.live;

  return (
    <main>
      <section className="authpage">
        <div className="wrap">
          <h1>Welcome, {user.name.split(" ")[0]}</h1>
          <p className="sub">This is your FlightPath dashboard.</p>
          {checkoutNote && <p className="notice" role="status">{checkoutNote}</p>}
          {billing?.status === "past_due" && (
            <p className="mistake" role="alert">
              Your last payment didn&rsquo;t go through. Stripe will try again; update your card under Manage subscription to keep your membership.
            </p>
          )}

          <div className="plans">
            <div>
              <h3>Your account</h3>
              <p>{user.name}</p>
              <p>{user.email}</p>
              <p className="note">Member since {since}</p>
            </div>
            <div>
              <h3>Form checks</h3>
              {usage ? (
                <>
                  <p>{Math.max(0, usage.limit - usage.used)} of {usage.limit} left today</p>
                  <p>{Math.max(0, usage.monthLimit - usage.monthUsed)} of {usage.monthLimit} left this month</p>
                  <p className="note">{checks.length ? `${checks.length} saved below.` : "Your saved form checks will appear below."} The daily limit resets at midnight Eastern; the monthly one on {fmtDate(usage.monthResetsAt)}.</p>
                  <p><a href="/#ai">New form check</a></p>
                </>
              ) : (
                <p>The AI form check is part of Player and Pro. <a href="/#membership">See membership</a></p>
              )}
            </div>
            <div>
              <h3>Membership</h3>
              <p>
                <span className="badge" data-plan={plan}>{PLAN_LABEL[plan]}</span>
              </p>
              <p className="note">
                {plan === "visitor"
                  ? "Simulator, grips, cues and the drill library."
                  : plan === "player"
                    ? `Fault fixes, four-week drill plans and ${PLAN_INFO.player.daily} form checks a day (${PLAN_INFO.player.monthly} a month).`
                    : `Full access: everything in Player, advanced variations, coach video review and ${PLAN_INFO.pro.daily} form checks a day (${PLAN_INFO.pro.monthly} a month).`}
              </p>
              {subscribed && billing?.plan && billing.periodEnd && (
                <p className="note">
                  {PLAN_INFO[billing.plan].price} a month.{" "}
                  {billing.cancelAtPeriodEnd
                    ? `Cancelled: access continues until ${fmtDate(billing.periodEnd)}.`
                    : `Renews on ${fmtDate(billing.periodEnd)}.`}
                </p>
              )}
              {grant && <p className="note">{PLAN_LABEL[grant.plan]} access given by FlightPath{grant.expiresAt ? ` until ${fmtDate(grant.expiresAt)}` : ""}.</p>}
              <div className="billing-actions">
                {canManage && <ManageBillingButton label={subscribed ? "Manage subscription" : "Billing history"} />}
                {plan !== "pro" && !grant && <a className={canManage ? "btn ghost" : "btn"} href="/#membership">{plan === "visitor" ? "See plans" : "Upgrade to Pro"}</a>}
              </div>
            </div>
          </div>

          {paid && (
            <section className="fc-history" aria-labelledby="historyTitle">
              <h2 id="historyTitle">Your form checks</h2>
              {checks.length === 0 ? (
                <p className="sub">No form checks yet. <a href="/#ai">Analyze a throw</a> and the feedback will be saved here.</p>
              ) : (
                <>
                  <p className="note">Only the written feedback is saved. The frames aren&rsquo;t stored, so frame numbers refer to the stills used at the time.</p>
                  {checks.map((c, i) => (
                    <details key={c.id} className="fc-item" open={i === 0}>
                      <summary><span>
                        <strong>{c.throwType[0].toUpperCase() + c.throwType.slice(1)}</strong>
                        {c.shot && c.shot !== "unsure" ? ` (${SHOT_LABEL[c.shot].toLowerCase()})` : ""} · {formatWhen(c.createdAt)}
                        {c.feedback.assessable && c.feedback.fixFirst ? (
                          <span className="note"> · Fix first: {c.feedback.fixFirst.issue}</span>
                        ) : (
                          <span className="note"> · Unable to assess</span>
                        )}
                      </span></summary>
                      <FormCheckResult check={c} showMeta={false} />
                    </details>
                  ))}
                </>
              )}
            </section>
          )}

          <p className="row authactions">
            <a className="btn" href="/#simulator">Back to the simulator</a>
            <LogoutButton />
          </p>
        </div>
      </section>
    </main>
  );
}
