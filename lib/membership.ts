import "server-only";
import { getSession } from "./auth";
import { PLANS, type Plan } from "./auth-options";

/** 1 = Visitor (free), 2 = Player, 3 = Pro. */
export type Tier = 1 | 2 | 3;

export const PLAN_TIER: Record<Plan, Tier> = { visitor: 1, player: 2, pro: 3 };

export type Membership = { signedIn: boolean; plan: Plan; tier: Tier; userId: string | null };

/**
 * The visitor's real membership, read on the server from their session and the
 * plan stored in the database. Logged-out visitors are treated as Visitor (free).
 * Nothing the browser sends can change this except a valid login session.
 */
export async function getMembership(): Promise<Membership> {
  const session = await getSession();
  if (!session) return { signedIn: false, plan: "visitor", tier: 1, userId: null };
  const raw = (session.user as { plan?: string }).plan;
  const plan: Plan = PLANS.includes(raw as Plan) ? (raw as Plan) : "visitor";
  return { signedIn: true, plan, tier: PLAN_TIER[plan], userId: session.user.id };
}

/** True if this membership may see content that needs `need`. */
export function canAccess(m: Membership, need: Tier) {
  return m.tier >= need;
}
