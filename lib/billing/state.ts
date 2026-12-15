import "server-only";
import type { Membership } from "../membership";
import type { PlanButtonState } from "@/components/PlanButton";
import { stripeSetup } from "./stripe";
import { billingForUser, grantForUser, hasAccess } from "./sync";

/** What the membership buttons should offer this visitor (decided on the server). */
export async function planButtonState(m: Membership, userId: string | null): Promise<PlanButtonState> {
  const paymentsOpen = stripeSetup().enabled;
  if (!userId) return { paymentsOpen, signedIn: false, current: "visitor", subscribed: false, granted: false };
  const [row, grant] = await Promise.all([billingForUser(userId), grantForUser(userId)]);
  return {
    paymentsOpen,
    signedIn: true,
    current: m.plan,
    subscribed: !!row?.subscriptionId && hasAccess(row.status),
    granted: !!grant,
  };
}
