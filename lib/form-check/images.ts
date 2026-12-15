import "server-only";
import { FRAME_RULES } from "./schema";

/*
 * Server-side checks on each frame before anything is sent to the AI. The browser is
 * never trusted: a modified page could send huge images (which cost more) or non-images.
 */

/** Reads width/height from a JPEG's start-of-frame marker. Returns null if it isn't a valid JPEG. */
export function jpegSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xff) { i++; continue; } // padding
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) return null;
    // SOF0–SOF15, except DHT (C4), JPG (C8) and DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

/** Only the labels the FlightPath page itself writes are accepted (no free text reaches the AI this way). */
const LABEL = /^(at the release point the member marked|about \d{1,2}(\.\d{1,2})? s (before|after) the release point the member marked|\d{1,3}(\.\d{1,2})? s into the video|photo [1-8] of [3-8])$/;

export type CheckedFrame = { label: string; base64: string; width: number; height: number };

/** Returns the frames ready to send, or a plain-English reason they were refused. */
export function checkFrames(frames: { label: string; data: string }[]): { ok: true; frames: CheckedFrame[] } | { ok: false; reason: string } {
  const out: CheckedFrame[] = [];
  for (const [n, f] of frames.entries()) {
    if (!LABEL.test(f.label)) return { ok: false, reason: `Frame ${n + 1} has an unexpected label.` };
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(f.data)) return { ok: false, reason: `Frame ${n + 1} is not a valid image.` };
    const buf = Buffer.from(f.data, "base64");
    if (buf.length > FRAME_RULES.maxBytes) return { ok: false, reason: `Frame ${n + 1} is too large.` };
    const size = jpegSize(buf);
    if (!size) return { ok: false, reason: `Frame ${n + 1} is not a JPEG image.` };
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    if (long > FRAME_RULES.maxEdge || short < FRAME_RULES.minEdge / 2 || long < FRAME_RULES.minEdge) {
      return { ok: false, reason: `Frame ${n + 1} has an unsupported size.` };
    }
    out.push({ label: f.label, base64: f.data, width: size.width, height: size.height });
  }
  return { ok: true, frames: out };
}
