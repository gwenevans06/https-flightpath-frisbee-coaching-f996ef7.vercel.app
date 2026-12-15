/*
 * The single place that decides a member's level (user.plan).
 *
 *   level = the higher of:
 *     - their Stripe subscription's plan, if its status still gives access
 *       (active, or past_due while Stripe retries a failed payment), and
 *     - a FlightPath access grant (demo / grader), if it hasn't expired.
 *
 * Members can never write user.plan themselves: Better Auth marks it input: false, and this
 * function only runs on the server (after Stripe data is verified, or from an admin script).
 * Kept free of "server-only" so the setup scripts can use it too.
 */
import type pg from "pg";
import { ACCESS_STATUSES } from "./plans.ts";

type Db = Pick<pg.Pool, "query"> | Pick<pg.PoolClient, "query">;
const RANK = { visitor: 0, player: 1, pro: 2 } as const;
type Level = keyof typeof RANK;

export async function recomputePlan(db: Db, userId: string): Promise<Level> {
  const { rows } = await db.query<{ sub: Level | null; grant: Level | null }>(
    `select
       (select plan from billing where "userId" = $1 and status = any($2::text[])) as sub,
       (select plan from access_grant where "userId" = $1 and ("expiresAt" is null or "expiresAt" > now())) as "grant"`,
    [userId, ACCESS_STATUSES as unknown as string[]],
  );
  const { sub, grant } = rows[0] ?? { sub: null, grant: null };
  const level = [sub ?? "visitor", grant ?? "visitor"].reduce<Level>((a, b) => (RANK[b as Level] > RANK[a] ? (b as Level) : a), "visitor");
  await db.query(`update "user" set plan = $2 where id = $1 and plan is distinct from $2`, [userId, level]);
  return level;
}
