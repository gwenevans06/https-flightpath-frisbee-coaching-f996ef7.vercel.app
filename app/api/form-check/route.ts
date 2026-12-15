import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { PLANS, type Plan } from "@/lib/auth-options";
import { analyzeThrow } from "@/lib/form-check/analyze";
import { checkFrames } from "@/lib/form-check/images";
import { FormCheckRequest } from "@/lib/form-check/schema";
import { complete, fail, getUsage, reserve } from "@/lib/form-check/store";

/*
 * POST /api/form-check: analyze one throw.  GET /api/form-check: today's usage.
 *
 * Every check happens here on the server, so a modified browser can't skip any of them:
 *   1. same-site request   2. logged in   3. Player or Pro (read from the database)
 *   4. valid, small JPEG frames   5. daily limits (per member and site-wide)
 */

export const maxDuration = 120; // seconds; the AI usually answers well within this
const MAX_BODY_BYTES = 3_500_000;

const noStore = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

async function member() {
  const session = await getSession();
  if (!session) return null;
  const raw = (session.user as { plan?: string }).plan;
  const plan: Plan = PLANS.includes(raw as Plan) ? (raw as Plan) : "visitor";
  return { userId: session.user.id, plan };
}

function sameSite(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function GET() {
  const m = await member();
  if (!m) return json({ error: "Log in to use the form check." }, 401);
  if (m.plan === "visitor") return json({ error: "The AI form check is part of Player and Pro." }, 403);
  return json({ usage: await getUsage(m.userId, m.plan) });
}

export async function POST(req: NextRequest) {
  if (!sameSite(req)) return json({ error: "This request was blocked." }, 403);

  const m = await member();
  if (!m) return json({ error: "Log in to use the form check." }, 401);
  if (m.plan === "visitor") return json({ error: "The AI form check is part of Player and Pro." }, 403);

  // Body: size cap first, then shape, then each image.
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return json({ error: "Those frames are too large. Try again." }, 413);
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Those frames are too large. Try again." }, 413);
  let parsed;
  try {
    parsed = FormCheckRequest.safeParse(JSON.parse(raw));
  } catch {
    return json({ error: "That request couldn't be read." }, 400);
  }
  if (!parsed.success) return json({ error: "That request couldn't be read. Reload the page and try again." }, 400);
  const body = parsed.data;
  const checked = checkFrames(body.frames);
  if (!checked.ok) return json({ error: checked.reason + " Try picking the frames again." }, 400);

  // Daily limits (atomic), then the paid AI call.
  const slot = await reserve(m.userId, m.plan, body.throwType, body.hand, body.shot, checked.frames.length);
  if (!slot.ok) {
    const resetDay = new Date(slot.usage.monthResetsAt).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" });
    const error =
      slot.reason === "user_limit"
        ? `You've used all ${slot.usage.limit} of today's form checks. They reset at midnight Eastern time.`
        : slot.reason === "month_limit"
          ? `You've used all ${slot.usage.monthLimit} form checks for this billing month. They reset on ${resetDay}.`
          : "The form check has reached its limit for today across all members. Please try again tomorrow.";
    return json({ error, usage: slot.usage }, 429);
  }

  try {
    const result = await analyzeThrow(body, checked.frames);
    if (!result.ok) {
      await fail(slot.id, result.billed, result.logReason);
      console.error(`[form-check] analysis ${slot.id} failed: ${result.logReason}`);
      return json({ error: result.userMessage, usage: await getUsage(m.userId, m.plan) }, 502);
    }
    await complete(slot.id, result.feedback, result.model, result.inputTokens, result.outputTokens);
    console.log(`[form-check] ${slot.id} done: model ${result.model}, ${result.inputTokens} in / ${result.outputTokens} out tokens`);
    return json({
      check: {
        id: slot.id,
        createdAt: new Date().toISOString(),
        throwType: body.throwType,
        hand: body.hand,
        shot: body.shot,
        frameCount: checked.frames.length,
        feedback: result.feedback,
      },
      usage: slot.usage,
    });
  } catch (err) {
    await fail(slot.id, false, "unexpected server error").catch(() => {});
    console.error(`[form-check] analysis ${slot.id} crashed:`, err instanceof Error ? err.message : err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}
