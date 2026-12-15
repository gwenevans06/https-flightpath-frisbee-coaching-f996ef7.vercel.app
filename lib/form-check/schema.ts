/*
 * The shapes shared by the browser, the server route and the AI:
 *  - what the browser may send (checked again on the server), and
 *  - the exact JSON the AI must answer with (enforced by the API's structured outputs).
 */
import { z } from "zod";
import { DRILL_IDS } from "./drills";

export const THROW_TYPES = ["backhand", "forehand", "hammer"] as const;
export const HANDS = ["right", "left"] as const;
export type ThrowType = (typeof THROW_TYPES)[number];
/** What the member says they were trying to throw (optional). Lets the AI judge release angle against intent. */
export const SHOTS = ["unsure", "flat", "outside-in", "inside-out", "high-release", "low-release"] as const;
export type Shot = (typeof SHOTS)[number];
export const SHOT_LABEL: Record<Shot, string> = {
  unsure: "Not sure / not saying",
  flat: "Flat",
  "outside-in": "Outside-in (hyzer)",
  "inside-out": "Inside-out",
  "high-release": "High release",
  "low-release": "Low release",
};
export type Hand = (typeof HANDS)[number];

/** Frame limits. Frames are JPEG stills made in the browser; the video never leaves the device. */
export const FRAME_RULES = {
  min: 3,
  max: 8,
  maxEdge: 1024, // longest side in pixels (keeps image cost predictable)
  minEdge: 160,
  maxBytes: 350_000, // per frame
  noteMax: 300,
  labelMax: 60,
} as const;

/** The request body the browser sends to /api/form-check. */
export const FormCheckRequest = z.object({
  throwType: z.enum(THROW_TYPES),
  hand: z.enum(HANDS),
  shot: z.enum(SHOTS).optional().default("unsure"),
  note: z.string().max(FRAME_RULES.noteMax).optional().default(""),
  source: z.enum(["video", "photos"]),
  frames: z
    .array(
      z.object({
        label: z.string().max(FRAME_RULES.labelMax),
        data: z.string().max(Math.ceil((FRAME_RULES.maxBytes * 4) / 3) + 8), // base64 JPEG, no data: prefix
      }),
    )
    .min(FRAME_RULES.min)
    .max(FRAME_RULES.max),
});
export type FormCheckRequest = z.infer<typeof FormCheckRequest>;

export const AREAS = [
  "Grip",
  "Footwork",
  "Weight transfer",
  "Hip and shoulder rotation",
  "Wrist",
  "Release angle",
  "Follow-through",
] as const;

/** The JSON the AI must return. Kept free of length rules (the server trims instead). */
export const FormFeedback = z.object({
  assessable: z
    .boolean()
    .describe("false if the frames do not show a player throwing clearly enough to coach (wrong subject, too blurry, too far away, cut off)"),
  summary: z.string().describe("One or two sentences: the overall picture of this throw, in plain words"),
  areas: z
    .array(
      z.object({
        area: z.enum(AREAS),
        status: z.enum(["good", "needs work", "not visible"]),
        note: z.string().describe("Short, specific, naming frame numbers; for 'not visible', say what hid it"),
      }),
    )
    .describe("Exactly one entry per area, in the order listed in the instructions"),
  working: z
    .array(z.object({ point: z.string(), frames: z.array(z.number().int()) }))
    .describe("1 to 3 things that are working, each tied to the frames that show it"),
  fixFirst: z
    .object({
      issue: z.string().describe("The single most important thing to fix"),
      evidence: z.string().describe("Only what is visible in the frames, with frame numbers. No claims about disc flight."),
      why: z.string().describe("The likely effect, worded as likely (\"tends to\", \"often\"), never as an observed flight result"),
      cue: z.string().describe("One short cue the player can say to themselves"),
      frames: z.array(z.number().int()),
    })
    .nullable()
    .describe("null only when assessable is false"),
  thenWorkOn: z
    .array(z.object({ issue: z.string(), cue: z.string(), frames: z.array(z.number().int()) }))
    .describe("0 to 2 secondary points, after the first fix"),
  drill: z
    .object({
      id: z.enum(DRILL_IDS),
      how: z.string().describe("How to use this drill for this throw and this fix, including any adaptation"),
    })
    .nullable()
    .describe("null only when assessable is false"),
  limitations: z
    .array(z.string())
    .describe("1 to 4 honest limits of this analysis: camera angle, blur, missing moments, what stills cannot show"),
  confidence: z.enum(["low", "medium", "high"]).describe("How clearly the frames show the mechanics. Use low when angle, blur, distance or missing moments limit what you can see."),
});
export type FormFeedback = z.infer<typeof FormFeedback>;

/** One saved form check, as shown on the dashboard and returned to the browser. */
export type SavedFormCheck = {
  id: string;
  createdAt: string;
  throwType: ThrowType;
  hand: Hand;
  shot: Shot | null;
  frameCount: number;
  feedback: FormFeedback;
};

/** Daily and billing-month allowance. remaining = what can still be used right now (the smaller of the two). */
export type FormCheckUsage = {
  limit: number; // per day
  used: number; // today
  remaining: number;
  resetsAt: string;
  monthLimit: number;
  monthUsed: number;
  monthResetsAt: string;
};
