import type { Metadata } from "next";
import LogoutButton from "@/components/LogoutButton";
import { requireSession } from "@/lib/auth";
import { PLANS, type Plan } from "@/lib/auth-options";

const PLAN_LABEL: Record<Plan, string> = { visitor: "Visitor", player: "Player", pro: "Pro" };

export const metadata: Metadata = { title: "Dashboard · FlightPath" };

export default async function DashboardPage() {
  // Server-side check: visitors who aren't logged in are sent to /login.
  const { user } = await requireSession();
  const plan: Plan = PLANS.includes(user.plan as Plan) ? (user.plan as Plan) : "visitor";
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
              <p>Your saved AI form checks will appear here.</p>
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

          <p className="row authactions">
            <a className="btn" href="/#simulator">Back to the simulator</a>
            <LogoutButton />
          </p>
        </div>
      </section>
    </main>
  );
}
