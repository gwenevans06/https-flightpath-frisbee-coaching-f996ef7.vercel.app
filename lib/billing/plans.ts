/*
 * Membership prices and AI form check limits. One list, used by the homepage, the dashboard,
 * the checkout and the server-side limits. (Safe for browsers: no secrets here.)
 */

export type PaidPlan = "player" | "pro";

export const PLAN_INFO: Record<PaidPlan, { name: string; price: string; cents: number; daily: number; monthly: number }> = {
  player: { name: "Player", price: "$9.99", cents: 999, daily: 3, monthly: 30 },
  pro: { name: "Pro", price: "$19.99", cents: 1999, daily: 10, monthly: 75 },
};

/** Subscription states that keep paid access. past_due = a payment failed and Stripe is retrying. */
export const ACCESS_STATUSES = ["active", "trialing", "past_due"] as const;
