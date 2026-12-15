import "server-only";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/* Small helpers shared by the billing endpoints. */

export const noStore = { "Cache-Control": "private, no-store" };
export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** The site's own address, taken from a same-site request (refuses requests from other websites). */
export function siteOrigin(req: NextRequest): string | null {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return null;
  try {
    const u = new URL(origin);
    return u.host === host ? u.origin : null;
  } catch {
    return null;
  }
}
