import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { CheckedFrame } from "./images";
import { introText, SYSTEM_PROMPT } from "./prompt";
import { AREAS, FormFeedback, type FormCheckRequest } from "./schema";

/*
 * Sends the checked frames to Claude and returns validated feedback.
 * The API key (ANTHROPIC_API_KEY) is read on the server only and is never sent to browsers.
 */

export const MODEL = "claude-opus-5-5";
const MAX_TOKENS = 16000; // hard ceiling on the AI's output (including its thinking) per analysis

/** Local automated tests only: fake answers, no paid calls. Never active on Vercel. */
export const MOCK_AI = process.env.AI_TRANSPORT === "mock" && !process.env.VERCEL_ENV;

export type AnalysisResult =
  | { ok: true; feedback: FormFeedback; model: string; inputTokens: number; outputTokens: number }
  | { ok: false; billed: boolean; userMessage: string; logReason: string };

let client: Anthropic | undefined;

export async function analyzeThrow(req: FormCheckRequest, frames: CheckedFrame[]): Promise<AnalysisResult> {
  if (MOCK_AI) return mockAnalysis(req, frames);
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ok: false, billed: false, userMessage: "The form check isn't set up yet. Please try again later.", logReason: "ANTHROPIC_API_KEY missing" };
  }
  client ??= new Anthropic({ timeout: 110_000, maxRetries: 1 });

  const content: Anthropic.Beta.BetaContentBlockParam[] = [{ type: "text", text: introText(req) }];
  frames.forEach((f, i) => {
    content.push({ type: "text", text: `Frame ${i + 1}: ${f.label}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: f.base64 } });
  });

  try {
    const res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content }],
      output_config: { effort: "high", format: betaZodOutputFormat(FormFeedback) },
      // If Claude's safety checks decline a request, the API retries it on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    const usage = { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
    if (res.stop_reason === "refusal") {
      return { ok: false, billed: true, userMessage: "The AI couldn't analyze these frames. Try a different clip of the throw.", logReason: "refusal" };
    }
    if (res.stop_reason === "max_tokens" || !res.parsed_output) {
      return { ok: false, billed: true, userMessage: "The analysis didn't finish properly. Please try again.", logReason: `unusable output (${res.stop_reason})` };
    }
    return { ok: true, feedback: tidy(res.parsed_output, frames.length), model: res.model, ...usage };
  } catch (err) {
    // Most specific first. None of these is billed: the API returned an error, not an answer.
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      return { ok: false, billed: false, userMessage: "The form check isn't available right now. Please try again later.", logReason: "API key rejected" };
    }
    if (err instanceof Anthropic.PaymentRequiredError) {
      return { ok: false, billed: false, userMessage: "The form check isn't available right now. Please try again later.", logReason: "API billing problem (credits or spend limit)" };
    }
    if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.OverloadedError) {
      return { ok: false, billed: false, userMessage: "The AI is busy right now. Please try again in a minute.", logReason: "rate limited / overloaded" };
    }
    if (err instanceof Anthropic.BadRequestError) {
      return { ok: false, billed: false, userMessage: "These frames couldn't be analyzed. Try a different clip.", logReason: `bad request: ${err.message.slice(0, 200)}` };
    }
    if (err instanceof Anthropic.APIConnectionError) {
      return { ok: false, billed: false, userMessage: "The analysis took too long or couldn't connect. Please try again.", logReason: "connection error / timeout" };
    }
    if (err instanceof Anthropic.APIError) {
      return { ok: false, billed: false, userMessage: "Something went wrong with the analysis. Please try again.", logReason: `API error ${err.status}` };
    }
    throw err;
  }
}

/** Enforce the limits the prompt asks for (the schema can't), and drop invalid frame numbers. */
function tidy(f: FormFeedback, frameCount: number): FormFeedback {
  if (!f.assessable) {
    // Unusable footage: never show coaching sections, whatever the model returned.
    return {
      ...f,
      areas: AREAS.map((a) => ({ area: a, status: "not visible" as const, note: f.areas.find((x) => x.area === a)?.note || "Not visible in these frames." })),
      working: [],
      fixFirst: null,
      thenWorkOn: [],
      drill: null,
      limitations: f.limitations.slice(0, 4),
    };
  }
  const fr = (list: number[]) => [...new Set(list.filter((n) => n >= 1 && n <= frameCount))].sort((a, b) => a - b);
  const areas = AREAS.map(
    (a) => f.areas.find((x) => x.area === a) ?? { area: a, status: "not visible" as const, note: "Not assessed in this analysis." },
  );
  return {
    ...f,
    areas,
    working: f.working.slice(0, 3).map((w) => ({ ...w, frames: fr(w.frames) })),
    fixFirst: f.fixFirst ? { ...f.fixFirst, frames: fr(f.fixFirst.frames) } : null,
    thenWorkOn: f.thenWorkOn.slice(0, 2).map((t) => ({ ...t, frames: fr(t.frames) })),
    limitations: f.limitations.slice(0, 4),
  };
}

/** Deterministic fake feedback for local tests. Clearly labelled so it can't be mistaken for real output. */
async function mockAnalysis(req: FormCheckRequest, frames: CheckedFrame[]): Promise<AnalysisResult> {
  await new Promise((r) => setTimeout(r, 400));
  if (req.note.includes("[mock-error]")) {
    return { ok: false, billed: false, userMessage: "The AI is busy right now. Please try again in a minute.", logReason: "mock error" };
  }
  const n = frames.length;
  if (req.note.includes("[mock-unusable]")) {
    return {
      ok: true, model: "mock", inputTokens: 0, outputTokens: 0,
      feedback: tidy({
        assessable: false,
        summary: "[TEST FEEDBACK, not real AI] These frames show a field from high above, not a player throwing.",
        areas: AREAS.map((area) => ({ area, status: "good" as const, note: "Too far away to see." })),
        working: [{ point: "should be removed", frames: [1] }],
        fixFirst: { issue: "should be removed", evidence: "", why: "", cue: "", frames: [] },
        thenWorkOn: [],
        drill: { id: "pivot", how: "should be removed" },
        limitations: ["Film from the side, about 5 meters away, with your whole body in frame."],
        confidence: "high",
      }, n),
    };
  }
  const low = req.note.includes("[mock-low]");
  return {
    ok: true,
    model: "mock",
    inputTokens: 0,
    outputTokens: 0,
    feedback: tidy(
      {
        assessable: true,
        summary: `[TEST FEEDBACK, not real AI] A ${req.hand}-handed ${req.throwType} across ${n} frames.`,
        areas: AREAS.map((area, i) => ({
          area,
          status: i === 0 ? "not visible" : i === 3 ? "needs work" : "good",
          note: i === 0 ? "The grip is too small to see in these frames." : `Test note for ${area.toLowerCase()} (frame ${Math.min(n, i + 1)}).`,
        })),
        working: [{ point: "Balanced set-up with the pivot foot planted.", frames: [1, 2] }],
        fixFirst: {
          issue: "Turn the hips before the arm.",
          evidence: "In frame 3 the arm is moving while the hips still face sideways.",
          why: "An arm-only throw loses power and spin.",
          cue: "Hips first, then arm.",
          frames: [3, 99],
        },
        thenWorkOn: [{ issue: "Finish toward the target.", cue: "Point where it should go.", frames: [n] }],
        drill: { id: "pivot", how: "Ten slow throws, starting each one with a hip turn." },
        limitations: ["Test data only.", "Still frames cannot show spin or flight."],
        confidence: low ? "low" : "medium",
      },
      n,
    ),
  };
}
