/*
 * Billing tables. Run by scripts/db-setup.ts (safe to run more than once).
 * Kept free of "server-only" so the plain-Node setup script can import it.
 *
 * billing       one row per member who has started a Stripe checkout: their Stripe customer,
 *               current subscription, its status and billing period. Written only by the server
 *               from data fetched from Stripe.
 * access_grant  membership given by FlightPath itself, not paid through Stripe (the test-only
 *               demo account, and later the grader account). Written only by server-side scripts.
 */
export const BILLING_TABLES_SQL = `
create table if not exists billing (
  "userId" text primary key references "user"(id) on delete cascade,
  "customerId" text not null unique,
  livemode boolean not null,
  "subscriptionId" text,
  status text,
  plan text check (plan in ('player','pro')),
  "periodStart" timestamptz,
  "periodEnd" timestamptz,
  "cancelAtPeriodEnd" boolean not null default false,
  "updatedAt" timestamptz not null default now()
);
create table if not exists access_grant (
  "userId" text primary key references "user"(id) on delete cascade,
  plan text not null check (plan in ('player','pro')),
  reason text not null,
  "expiresAt" timestamptz,
  "createdAt" timestamptz not null default now()
);
`;
