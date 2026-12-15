import "server-only";
import { pool, type Plan } from "../auth-options";
import type { FormCheckUsage, FormFeedback, Hand, SavedFormCheck, Shot, ThrowType } from "./schema";

/*
 * Saved form checks and the daily limits.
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

export const DAILY_LIMIT: Record<Plan, number> = { visitor: 0, player: 3, pro: 10 };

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

export async function getUsage(userId: string, plan: Plan): Promise<FormCheckUsage> {
  const { rows } = await pool.query<{ n: number }>(
    `select count(*)::int n from form_check where "userId" = $1 and day = (now() at time zone '${TZ}')::date and ${COUNTS}`,
    [userId],
  );
  const limit = DAILY_LIMIT[plan];
  const used = rows[0].n;
  return { limit, used, remaining: Math.max(0, limit - used), resetsAt: nextMidnightEastern() };
}

export type Reservation =
  | { ok: true; id: string; usage: FormCheckUsage }
  | { ok: false; reason: "user_limit" | "site_limit"; usage: FormCheckUsage };

/**
 * Atomically checks the member's and the site's daily limits and, if there is room,
 * records a "pending" analysis. A database lock makes simultaneous requests wait their
 * turn, so nobody can get past the limit by clicking many times at once.
 */
export async function reserve(userId: string, plan: Plan, throwType: ThrowType, hand: Hand, shot: Shot, frameCount: number): Promise<Reservation> {
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query(`select pg_advisory_xact_lock(hashtext('flightpath_form_check'))`);
    const { rows } = await db.query<{ mine: number; site: number }>(
      `select count(*) filter (where "userId" = $1)::int mine, count(*)::int site
         from form_check where day = (now() at time zone '${TZ}')::date and ${COUNTS}`,
      [userId],
    );
    const limit = DAILY_LIMIT[plan];
    const usage = (used: number): FormCheckUsage => ({ limit, used, remaining: Math.max(0, limit - used), resetsAt: nextMidnightEastern() });
    if (rows[0].mine >= limit) {
      await db.query("rollback");
      return { ok: false, reason: "user_limit", usage: usage(rows[0].mine) };
    }
    if (rows[0].site >= SITE_DAILY_LIMIT) {
      await db.query("rollback");
      return { ok: false, reason: "site_limit", usage: usage(rows[0].mine) };
    }
    const ins = await db.query<{ id: string }>(
      `insert into form_check ("userId", day, status, "throwType", hand, shot, "frameCount")
       values ($1, (now() at time zone '${TZ}')::date, 'pending', $2, $3, $4, $5) returning id`,
      [userId, throwType, hand, shot, frameCount],
    );
    await db.query("commit");
    return { ok: true, id: ins.rows[0].id, usage: usage(rows[0].mine + 1) };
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
      where "userId" = $1 and status = 'done' order by "createdAt" desc limit $2`,
    [userId, limit],
  );
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}
