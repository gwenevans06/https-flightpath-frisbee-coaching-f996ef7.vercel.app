import "server-only";
import type Stripe from "stripe";
import { pool } from "../auth-options";
import { recomputePlan } from "./access";
import { ACCESS_STATUSES, type PaidPlan } from "./plans";
import { planForPrice, stripeSetup, type StripeSetup } from "./stripe";

/*
 * Copies a member's subscription from Stripe into the database, then recomputes their level.
 * Always works from the subscription as Stripe reports it *now* (fetched from Stripe's API),
 * so events arriving late or out of order can't leave anyone with the wrong level.
 */

type Ready = Extract<StripeSetup, { enabled: true }>;

export type BillingRow = {
  userId: string;
  customerId: string;
  livemode: boolean;
  subscriptionId: string | null;
  status: string | null;
  plan: PaidPlan | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
};

export async function billingForUser(userId: string): Promise<BillingRow | null> {
  const { rows } = await pool.query<BillingRow>(`select * from billing where "userId" = $1`, [userId]);
  return rows[0] ?? null;
}

export async function grantForUser(userId: string) {
  const { rows } = await pool.query<{ plan: PaidPlan; reason: string; expiresAt: Date | null }>(
    `select plan, reason, "expiresAt" from access_grant where "userId" = $1 and ("expiresAt" is null or "expiresAt" > now())`,
    [userId],
  );
  return rows[0] ?? null;
}

export const hasAccess = (status: string | null | undefined) => !!status && (ACCESS_STATUSES as readonly string[]).includes(status);

/** Fetches the subscription from Stripe and stores it. Returns false if it doesn't belong to a known member. */
export async function syncSubscription(setup: Ready, subscriptionId: string): Promise<boolean> {
  const sub = await setup.stripe.subscriptions.retrieve(subscriptionId);
  return applySubscription(setup, sub);
}

async function applySubscription(setup: Ready, sub: Stripe.Subscription): Promise<boolean> {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  if (sub.livemode !== setup.live) {
    console.error(`[billing] ignored subscription ${sub.id}: test/live mode doesn't match this site`);
    return false;
  }
  const db = await pool.connect();
  try {
    await db.query("begin");
    // Lock this member's billing row so two events for the same customer apply one at a time.
    const { rows } = await db.query<BillingRow>(`select * from billing where "customerId" = $1 for update`, [customerId]);
    const row = rows[0];
    if (!row) {
      await db.query("rollback");
      console.error(`[billing] ignored subscription ${sub.id}: unknown customer`);
      return false;
    }
    // A member has one subscription. An old, ended subscription must not overwrite a newer active one.
    if (row.subscriptionId && row.subscriptionId !== sub.id && hasAccess(row.status) && !hasAccess(sub.status)) {
      await db.query("rollback");
      return true;
    }
    const item = sub.items.data[0];
    const plan = planForPrice(setup, item?.price?.id);
    if (!plan) console.error(`[billing] subscription ${sub.id} has a price FlightPath doesn't sell; no access given`);
    await db.query(
      `update billing set "subscriptionId" = $2, status = $3, plan = $4, "periodStart" = to_timestamp($5), "periodEnd" = to_timestamp($6),
              "cancelAtPeriodEnd" = $7, "updatedAt" = now() where "userId" = $1`,
      [row.userId, sub.id, sub.status, plan, item?.current_period_start ?? null, item?.current_period_end ?? null, Boolean(sub.cancel_at_period_end || sub.cancel_at)],
    );
    await recomputePlan(db, row.userId);
    await db.query("commit");
    return true;
  } catch (err) {
    await db.query("rollback").catch(() => {});
    throw err;
  } finally {
    db.release();
  }
}

/** Finds or creates this member's Stripe customer (one per member), recording it in the database. */
export async function customerFor(setup: Ready, user: { id: string; email: string; name: string }): Promise<string> {
  const existing = await billingForUser(user.id);
  if (existing) {
    if (existing.livemode !== setup.live) throw new Error("billing row belongs to the other Stripe mode");
    return existing.customerId;
  }
  const customer = await setup.stripe.customers.create(
    { email: user.email, name: user.name, metadata: { userId: user.id } },
    { idempotencyKey: `flightpath-customer-${user.id}` },
  );
  await pool.query(
    `insert into billing ("userId", "customerId", livemode) values ($1, $2, $3) on conflict ("userId") do nothing`,
    [user.id, customer.id, setup.live],
  );
  return (await billingForUser(user.id))!.customerId;
}

/** After returning from Checkout: confirm the session belongs to this member, then sync right away. */
export async function confirmCheckout(setup: Ready, userId: string, sessionId: string): Promise<boolean> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const row = await billingForUser(userId);
  if (!row) return false;
  const session = await setup.stripe.checkout.sessions.retrieve(sessionId);
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
  if (customerId !== row.customerId || session.livemode !== setup.live || session.status !== "complete") return false;
  const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
  return subId ? syncSubscription(setup, subId) : false;
}
