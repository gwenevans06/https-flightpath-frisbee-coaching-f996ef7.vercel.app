import type { Metadata } from "next";
import FormCheckResult, { formatWhen } from "@/components/FormCheckResult";
import LogoutButton from "@/components/LogoutButton";
import { requireSession } from "@/lib/auth";
import { PLANS, type Plan } from "@/lib/auth-options";
import { getUsage, listForUser } from "@/lib/form-check/store";
import { SHOT_LABEL } from "@/lib/form-check/schema";

const PLAN_LABEL: Record<Plan, string> = { visitor: "Visitor", player: "Player", pro: "Pro" };

export const metadata: Metadata = { title: "Dashboard · FlightPath" };

export default async function DashboardPage() {
  // Server-side check: visitors who aren't logged in are sent to /login.
  const { user } = await requireSession();
  const plan: Plan = PLANS.includes(user.plan as Plan) ? (user.plan as Plan) : "visitor";
  const paid = plan !== "visitor";
  const [checks, usage] = paid ? await Promise.all([listForUser(user.id), getUsage(user.id, plan)]) : [[], null];
  const since = new Date(user.createdAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  return (
    <main>
      <section className="authpage">
        <div className="wrap">
          <h1>Welcome, {user.name.split(" ")[0]}</h1>
          <p className="sub">This is your FlightPath dashboard.</p>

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
                  <p>{usage.remaining} of {usage.limit} left today</p>
                  <p className="note">{checks.length ? `${checks.length} saved below.` : "Your saved form checks will appear below."} Limits reset at midnight Eastern.</p>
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
                  ? "Simulator, grips, cues and the drill library. Upgrades are coming soon."
                  : plan === "player"
                    ? "Fault fixes, four-week drill plans and the AI form check."
                    : "Full access: everything in Player, plus advanced variations and coach video review."}
              </p>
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
