"use client";

/*
 * AI form check, ported from the original site.
 *
 * NOTE: The original page used `window.claude.use('sample')`, which only exists inside
 * Claude's own artifact viewer. On a normal website it is missing, so this panel shows
 * "not available in this view". A later feature will replace it with our own server-side
 * AI endpoint (with the API key kept secret on the server).
 */

import { useEffect, useRef, useState } from "react";
import { useTier } from "./TierProvider";

type SampleResult = { text: string; truncated?: boolean };
type SampleFn = ((
  prompt: string,
  opts: { images: Blob[]; signal: AbortSignal; onText: (u: { text: string }) => void }
) => Promise<SampleResult>) & { limits: () => Promise<{ images?: { maxCount: number } }> };

declare global {
  interface Window {
    claude?: { use?: (name: string) => Promise<SampleFn> };
  }
}

function pick<T>(list: T[], n: number): T[] {
  if (list.length <= n) return list;
  const r: T[] = [];
  for (let i = 0; i < n; i++) r.push(list[Math.round((i * (list.length - 1)) / (n - 1))]);
  return r;
}

/** Pull n evenly spaced still frames (JPEG) out of a video file, in the browser. */
function grab(file: File, n: number): Promise<Blob[]> {
  return new Promise((res, rej) => {
    const v = document.createElement("video");
    const u = URL.createObjectURL(file);
    let done = false;
    const timer = setTimeout(fail, 30000);
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    function fail() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      URL.revokeObjectURL(u);
      rej(new Error("video"));
    }
    v.onerror = fail;
    v.onloadedmetadata = async () => {
      try {
        const d = v.duration;
        if (!isFinite(d) || d <= 0 || !v.videoWidth) return fail();
        const s = Math.min(1, 960 / v.videoWidth);
        const c = document.createElement("canvas");
        c.width = Math.round(v.videoWidth * s);
        c.height = Math.round(v.videoHeight * s);
        const x = c.getContext("2d")!;
        const got: Blob[] = [];
        for (let i = 0; i < n; i++) {
          await new Promise((r) => {
            v.onseeked = r;
            v.currentTime = (d * (i + 0.5)) / n;
          });
          x.drawImage(v, 0, 0, c.width, c.height);
          const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
          if (!b) return fail();
          got.push(b);
        }
        if (done) return;
        done = true;
        clearTimeout(timer);
        URL.revokeObjectURL(u);
        res(got);
      } catch {
        fail();
      }
    };
    v.src = u;
  });
}

function why(e: unknown) {
  const c = (e as { code?: string } | null)?.code;
  if (c === "not_granted") return "Allow Claude to run the check when asked, then try again.";
  if (c === "rate_limited") return "Too many checks in a short time. Wait a bit, then try again.";
  if (c === "image_rejected") return "One of the images could not be used. Try different photos or another video.";
  if (c === "session_expired") return "Sign in to Claude again, then try once more.";
  if (c === "refused") return "The check could not be run on these frames. Try a clearer clip.";
  return "Something went wrong. Try again in a moment.";
}

/** Turn the plain-text feedback into headings ("Fix this first:") and paragraphs. */
function Feedback({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <>
      {lines.map((l, i) =>
        /^[^.!?]{3,40}:$/.test(l) ? <h4 key={i}>{l.slice(0, -1)}</h4> : <p key={i}>{l}</p>
      )}
    </>
  );
}

export default function AiFormCheck() {
  const { tier, signedIn } = useTier();
  const [throwType, setThrowType] = useState("Backhand");
  const [hand, setHand] = useState("Right");
  const [frames, setFrames] = useState<Blob[]>([]);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [out, setOut] = useState<{ thinking: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [sample, setSample] = useState<SampleFn | null>(null);
  const maxN = useRef(6);
  const ctl = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);

  // Look for Claude's in-artifact AI helper (only present inside Claude's viewer).
  useEffect(() => {
    (async () => {
      let s: SampleFn | null = null;
      try {
        s = window.claude && window.claude.use ? await window.claude.use("sample") : null;
      } catch {
        s = null;
      }
      if (!s) {
        setStatus("The AI form check needs Claude, which is not available in this view. You can still book a session below.");
        return;
      }
      try {
        const lim = await s.limits();
        if (!lim.images) {
          setStatus("Image analysis is not available in this view. You can still book a session below.");
          return;
        }
        maxN.current = Math.min(6, lim.images.maxCount);
      } catch {}
      setSample(() => s);
    })();
    return () => urls.current.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  function reset() {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    setFrames([]);
    setThumbs([]);
  }

  async function take(fileList: FileList | null) {
    const list = fileList ? Array.from(fileList) : [];
    if (!list.length) return;
    reset();
    setOut(null);
    const vids = list.filter((f) => /^video\//.test(f.type));
    const imgs = list.filter((f) => /^image\/(jpeg|png|webp|gif)$/.test(f.type));
    if (!vids.length && !imgs.length) {
      setStatus("Choose a video, or JPEG, PNG or WebP photos.");
      return;
    }
    let blobs: Blob[];
    try {
      if (vids.length) {
        setStatus("Picking frames from your video...");
        blobs = await grab(vids[0], maxN.current);
      } else blobs = pick(imgs, maxN.current);
    } catch {
      setStatus("This browser could not read that video. Upload 3 to 6 photos from the throw instead, or try another file.");
      return;
    }
    const newUrls = blobs.map((b) => URL.createObjectURL(b));
    urls.current = newUrls;
    setFrames(blobs);
    setThumbs(newUrls);
    setStatus(blobs.length + (blobs.length === 1 ? " frame" : " frames") + " ready to analyze.");
  }

  async function analyze() {
    if (!sample || !frames.length || busy) return;
    setBusy(true);
    ctl.current = new AbortController();
    setOut({ thinking: true, text: "" });
    setStatus("");
    const ref = document.getElementById("p-" + throwType.toLowerCase())?.innerText ?? "";
    const prompt =
      "You are giving form feedback on a frisbee " + throwType.toLowerCase() + " thrown by a " + hand.toLowerCase() +
      "-handed player. The " + frames.length + " images are still frames from one throw, in time order from first to last.\n\n" +
      "Reference cues from the coach who runs this site:\n" + ref + "\n\n" +
      "Rules: comment only on what you can actually see. If the camera angle, blur or cropping hides something, say so instead of guessing. Refer to frames by number. Do not identify anyone, do not comment on body shape, and give no medical advice.\n\n" +
      "Answer in plain text with no markdown symbols, under 220 words. Use exactly these four headings, each on its own line ending with a colon, each followed by one or two short sentences:\n" +
      "What is working:\nFix this first:\nThen work on:\nTry this drill:\nUnder the drill heading, suggest one drill and name the cue it targets.";
    try {
      const r = await sample(prompt, {
        images: frames,
        signal: ctl.current.signal,
        onText: (u) => setOut({ thinking: false, text: u.text }),
      });
      setOut({ thinking: false, text: r.text });
      if (r.truncated) setStatus("The feedback was cut short. Try again with fewer frames.");
    } catch (e) {
      const err = e as { code?: string; text?: string } | null;
      if (err && err.code === "cancelled") {
        setOut(err.text ? { thinking: false, text: err.text } : null);
      } else {
        setOut(null);
        setStatus(why(e));
      }
    } finally {
      setBusy(false);
      ctl.current = null;
    }
  }

  const locked = tier < 2;

  return (
    <div className="wrap aigrid">
      <div>
        <h2>Get a form check without booking a session</h2>
        <p className="sub">
          Drop in a short video or a few photos of one throw. You get written feedback against the same cues I coach, for much less than a session.
        </p>
        <ul className="tips">
          <li>Film from the side with your whole body in frame. Three to six seconds of one throw is plenty.</li>
          <li>Only still frames are sent for analysis. The video itself is not uploaded.</li>
          <li>The feedback is automated and based on the cues above. It is not a replacement for a coach watching you in person.</li>
        </ul>
        <p className="note gate" id="aiGate" hidden={!locked}>
          The AI form check is part of Player and Pro. <a href="#membership">See membership</a>
          {!signedIn && (
            <>
              {" "}&middot; Already a member? <a href="/login">Log in</a>
            </>
          )}
        </p>
      </div>
      <div className="aipanel" id="aiPanel" inert={locked}>
        <div className="aictl">
          <label className="fld" htmlFor="throwType">
            Throw
            <select id="throwType" value={throwType} onChange={(e) => setThrowType(e.target.value)}>
              <option>Backhand</option>
              <option>Forehand</option>
              <option>Hammer</option>
            </select>
          </label>
          <label className="fld" htmlFor="hand">
            Throwing hand
            <select id="hand" value={hand} onChange={(e) => setHand(e.target.value)}>
              <option>Right</option>
              <option>Left</option>
            </select>
          </label>
        </div>
        <label
          className={over ? "drop over" : "drop"}
          id="drop"
          htmlFor="clip"
          onDragEnter={(e) => { e.preventDefault(); setOver(true); }}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={(e) => { e.preventDefault(); setOver(false); }}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
        >
          <strong>Drop your throw here</strong>
          <span>or tap to choose a video or photos</span>
          <input
            id="clip"
            type="file"
            accept="video/*,image/*"
            multiple
            onChange={(e) => { take(e.target.files); e.target.value = ""; }}
          />
        </label>
        <div className="frames" id="frames">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {thumbs.map((u, i) => <img key={u} src={u} alt={"Frame " + (i + 1) + " of your throw"} />)}
        </div>
        <div className="row">
          <button className="btn" id="analyze" type="button" disabled={busy || !sample || !frames.length} onClick={analyze}>
            Analyze my throw
          </button>
          <button className="btn ghost" id="stop" type="button" hidden={!busy} onClick={() => ctl.current?.abort()}>
            Stop
          </button>
        </div>
        <p className="note" id="status" aria-live="polite">{status}</p>
        <div className="out" id="out" aria-live="polite" hidden={!out}>
          {out && (out.thinking ? "Thinking..." : <Feedback text={out.text} />)}
        </div>
      </div>
    </div>
  );
}
