import "server-only";
import { pool, type Plan } from "../auth-options";
import { ACCESS_STATUSES, PLAN_INFO } from "../billing/plans";
import type { FormCheckUsage, FormFeedback, Hand, SavedFormCheck, Shot, ThrowType } from "./schema";

/*
 * Saved form checks and the limits.
 *
 * Limits (from lib/billing/plans.ts): Player 3 a day and 30 per billing month; Pro 10 a day and
 * 75 per billing month. The billing month is the member's current Stripe billing period; for
 * access given by FlightPath (demo, grader) it is the calendar month in Eastern time.
 *
 * Only the written feedback is stored: never images or video.
 * A "day" is the calendar day in US Eastern time (resets at midnight Eastern).
 *
 * Status of each row:
 *   pending      analysis in progress (counts toward the limit for 10 minutes)
 *   done         feedback saved (counts)
 *   error_billed the AI answered but the answer was unusable (counts: it still cost money)
 *   error        the AI service returned an error, so nothing was billed (does not count)
 */

export const DAILY_LIMIT: Record<Plan, number> = { visitor: 0, player: PLAN_INFO.player.daily, pro: PLAN_INFO.pro.daily };
export const MONTHLY_LIMIT: Record<Plan, number> = { visitor: 0, player: PLAN_INFO.player.monthly, pro: PLAN_INFO.pro.monthly };

/** Site-wide safety cap on paid analyses per day, across all members. */
export const SITE_DAILY_LIMIT = (() => {
  const n = Number(process.env.AI_SITE_DAILY_LIMIT);
  return Number.isInteger(n) && n > 0 ? n : 30;
})();

const TZ = "America/New_York";
const COUNTS = `(status in ('done','error_billed') or (status = 'pending' and "createdAt" > now() - interval '10 minutes'))`;

function nextMidnightEastern(): string {
  // Midnight Eastern at the start of tomorrow, as an ISO timestamp.
  const now = new Date();
  const eastern = new Date(now.toLocaleString("en-US", { timeZone: TZ }));
  const offsetMs = now.getTime() - eastern.getTime();
  const tomorrow = new Date(eastern);
  tomorrow.setHours(24, 0, 0, 0);
  return new Date(tomorrow.getTime() + offsetMs).toISOString();
}

type Db = { query: typeof pool.query };

/** Today's count, this billing month's count, the site's count today, and the month window. */
async function counts(db: Db, userId: string) {
  const { rows } = await db.query<{ today: number; month: number; site: number; monthEnd: Date }>(
    `with win as (
       select coalesce(b."periodStart", date_trunc('month', now() at time zone '${TZ}') at time zone '${TZ}') as s,
              coalesce(b."periodEnd", (date_trunc('month', now() at time zone '${TZ}') + interval '1 month') at time zone '${TZ}') as e
       from (select 1) one
       left join billing b on b."userId" = $1 and b.status = any($2::text[]) and b."periodStart" is not null and b."periodEnd" > now()
     )
     select count(*) filter (where f."userId" = $1 and f.day = (now() at time zone '${TZ}')::date)::int as today,
            count(*) filter (where f."userId" = $1 and f."createdAt" >= win.s)::int as "month",
            count(*) filter (where f.day = (now() at time zone '${TZ}')::date)::int as site,
            win.e as "monthEnd"
       from win left join form_check f on ${COUNTS.replaceAll('"createdAt"', 'f."createdAt"').replaceAll("status", "f.status")}
              and (f.day = (now() at time zone '${TZ}')::date or f."createdAt" >= win.s)
      group by win.e`,
    [userId, ACCESS_STATUSES as unknown as string[]],
  );
  return rows[0];
}

function usageFrom(plan: Plan, today: number, month: number, monthEnd: Date): FormCheckUsage {
  const limit = DAILY_LIMIT[plan];
  const monthLimit = MONTHLY_LIMIT[plan];
  return {
    limit,
    used: today,
    remaining: Math.max(0, Math.min(limit - today, monthLimit - month)),
    resetsAt: nextMidnightEastern(),
    monthLimit,
    monthUsed: month,
    monthResetsAt: new Date(monthEnd).toISOString(),
  };
}

export async function getUsage(userId: string, plan: Plan): Promise<FormCheckUsage> {
  const c = await counts(pool, userId);
  return usageFrom(plan, c.today, c.month, c.monthEnd);
}

export type Reservation =
  | { ok: true; id: string; usage: FormCheckUsage }
  | { ok: false; reason: "user_limit" | "month_limit" | "site_limit"; usage: FormCheckUsage };

/**
 * Atomically checks the member's daily and monthly limits and the site's daily cap and, if there
 * is room, records a "pending" analysis. A database lock makes simultaneous requests wait their
 * turn, so nobody can get past a limit by clicking many times at once.
 */
export async function reserve(userId: string, plan: Plan, throwType: ThrowType, hand: Hand, shot: Shot, frameCount: number): Promise<Reservation> {
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query(`select pg_advisory_xact_lock(hashtext('flightpath_form_check'))`);
    const c = await counts(db as unknown as Db, userId);
    const usage = usageFrom(plan, c.today, c.month, c.monthEnd);
    const stop = c.today >= DAILY_LIMIT[plan] ? "user_limit" : c.month >= MONTHLY_LIMIT[plan] ? "month_limit" : c.site >= SITE_DAILY_LIMIT ? "site_limit" : null;
    if (stop) {
      await db.query("rollback");
      return { ok: false, reason: stop, usage };
    }
    const ins = await db.query<{ id: string }>(
      `insert into form_check ("userId", day, status, "throwType", hand, shot, "frameCount")
       values ($1, (now() at time zone '${TZ}')::date, 'pending', $2, $3, $4, $5) returning id`,
      [userId, throwType, hand, shot, frameCount],
    );
    await db.query("commit");
    return { ok: true, id: ins.rows[0].id, usage: usageFrom(plan, c.today + 1, c.month + 1, c.monthEnd) };
  } catch (err) {
    await db.query("rollback").catch(() => {});
    throw err;
  } finally {
    db.release();
  }
}

export async function complete(id: string, feedback: FormFeedback, model: string, inputTokens: number, outputTokens: number) {
  await pool.query(
    `update form_check set status = 'done', feedback = $2, model = $3, "inputTokens" = $4, "outputTokens" = $5 where id = $1`,
    [id, JSON.stringify(feedback), model, inputTokens, outputTokens],
  );
}

export async function fail(id: string, billed: boolean, reason: string) {
  await pool.query(`update form_check set status = $2, error = $3 where id = $1`, [id, billed ? "error_billed" : "error", reason.slice(0, 300)]);
}

/** Saved checks for ONE account. The only way history is read: always filtered by the logged-in user's id. */
export async function listForUser(userId: string, limit = 50): Promise<SavedFormCheck[]> {
  if (!userId) return [];
  const { rows } = await pool.query<{ id: string; createdAt: Date; throwType: ThrowType; hand: Hand; shot: Shot | null; frameCount: number; feedback: FormFeedback }>(
    `select id, "createdAt", "throwType", hand, shot, "frameCount", feedback from form_check
      where "userId" = $1 and status = 'done' and feedback is not null order by "createdAt" desc limit $2`,
    [userId, limit],
  );
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}
