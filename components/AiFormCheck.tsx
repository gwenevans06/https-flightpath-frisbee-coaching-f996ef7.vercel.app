"use client";

/*
 * AI form check (Player and Pro).
 *
 * Privacy: the video stays on the member's device. The browser picks a few still frames,
 * shrinks them, and sends only those frames (plus throw type, hand and optional note) to
 * FlightPath's server, which checks membership and daily limits before asking the AI.
 * The server checks everything again: nothing here can unlock the feature.
 */

import { useEffect, useRef, useState } from "react";
import FormCheckResult from "./FormCheckResult";
import { useTier } from "./TierProvider";
import { FRAME_RULES, SHOT_LABEL, SHOTS, type FormCheckUsage, type SavedFormCheck, type Shot } from "@/lib/form-check/schema";

type Frame = { label: string; caption: string; data: string; url: string };

/** Offsets (seconds) around the marked release: set-up, reach back, pull, release, follow-through. */
const OFFSETS = [-1.0, -0.6, -0.35, -0.15, 0, 0.15, 0.4, 0.8];

function seek(v: HTMLVideoElement, t: number) {
  return new Promise<void>((res, rej) => {
    const timer = setTimeout(() => rej(new Error("seek")), 8000);
    v.onseeked = () => { clearTimeout(timer); res(); };
    v.currentTime = t;
  });
}

/** Draws the source into a canvas no bigger than maxEdge and returns a JPEG under the size limit. */
async function toJpeg(src: CanvasImageSource, w: number, h: number): Promise<{ data: string; url: string }> {
  const s = Math.min(1, FRAME_RULES.maxEdge / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  if (Math.max(c.width, c.height) < FRAME_RULES.minEdge) throw new Error("small");
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    const url = c.toDataURL("image/jpeg", q);
    const data = url.slice(url.indexOf(",") + 1);
    if ((data.length * 3) / 4 <= FRAME_RULES.maxBytes) return { data, url };
  }
  throw new Error("big");
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

export default function AiFormCheck() {
  const { tier, signedIn } = useTier();
  const locked = tier < 2;
  const [throwType, setThrowType] = useState<"backhand" | "forehand" | "hammer">("backhand");
  const [hand, setHand] = useState<"right" | "left">("right");
  const [shot, setShot] = useState<Shot>("unsure");
  const [note, setNote] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [release, setRelease] = useState(0);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [source, setSource] = useState<"video" | "photos">("video");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"" | "frames" | "analyzing">("");
  const [over, setOver] = useState(false);
  const [usage, setUsage] = useState<FormCheckUsage | null>(null);
  const [result, setResult] = useState<SavedFormCheck | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Today's remaining checks (server-side count).
  useEffect(() => {
    if (locked) return;
    fetch("/api/form-check", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => j.usage && setUsage(j.usage))
      .catch(() => {});
  }, [locked]);

  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);

  function clearAll() {
    setFrames([]);
    setResult(null);
    setStatus("");
    setDuration(0);
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl("");
  }

  async function take(fileList: FileList | null) {
    const list = fileList ? Array.from(fileList) : [];
    if (!list.length) return;
    clearAll();
    const vid = list.find((f) => f.type.startsWith("video/"));
    if (vid) {
      setSource("video");
      setVideoUrl(URL.createObjectURL(vid));
      setStatus("Loading your video...");
      return;
    }
    const imgs = list.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type)).slice(0, FRAME_RULES.max);
    if (imgs.length < FRAME_RULES.min) {
      setStatus(`Choose a video, or ${FRAME_RULES.min} to ${FRAME_RULES.max} photos (JPEG, PNG or WebP) of one throw in order.`);
      return;
    }
    setSource("photos");
    setBusy("frames");
    try {
      const out: Frame[] = [];
      for (const [i, f] of imgs.entries()) {
        const bmp = await createImageBitmap(f);
        const j = await toJpeg(bmp, bmp.width, bmp.height);
        bmp.close();
        out.push({ label: `photo ${i + 1} of ${imgs.length}`, caption: `Photo ${i + 1}`, ...j });
      }
      setFrames(out);
      setStatus(`${out.length} photos ready. Check they're in throwing order, then analyze.`);
    } catch {
      setStatus("Those photos couldn't be read. Try JPEG photos, or a video instead.");
    } finally {
      setBusy("");
    }
  }

  function onLoaded() {
    const v = videoRef.current!;
    if (!isFinite(v.duration) || v.duration <= 0 || !v.videoWidth) {
      setStatus("This browser couldn't read that video. Try another file, or a few photos instead.");
      return;
    }
    setDuration(v.duration);
    const mid = v.duration / 2;
    setRelease(mid);
    v.currentTime = mid;
    setStatus("Move the slider to the moment the disc leaves the hand, then pick frames.");
  }

  function moveRelease(t: number) {
    setRelease(t);
    setFrames([]);
    setResult(null);
    if (videoRef.current) videoRef.current.currentTime = t;
  }

  async function pickFrames() {
    const v = videoRef.current;
    if (!v || !duration) return;
    setBusy("frames");
    setResult(null);
    setStatus("Picking frames...");
    try {
      v.pause();
      const end = Math.max(0, duration - 0.05);
      let plan = OFFSETS.map((o) => ({ o, t: Math.min(end, Math.max(0, release + o)) }));
      plan = plan.filter((p, i) => i === 0 || p.t - plan[i - 1].t > 0.06);
      if (plan.length < 4) {
        // Very short clip: spread frames evenly across it instead.
        plan = Array.from({ length: 6 }, (_, i) => ({ o: NaN, t: (end * (i + 0.5)) / 6 }));
      }
      const out: Frame[] = [];
      for (const p of plan) {
        await seek(v, p.t);
        const j = await toJpeg(v, v.videoWidth, v.videoHeight);
        const rel = p.t - release;
        const label = isNaN(p.o)
          ? `${fmt(p.t)} s into the video`
          : Math.abs(rel) < 0.02
            ? "at the release point the member marked"
            : `about ${fmt(Math.abs(rel))} s ${rel < 0 ? "before" : "after"} the release point the member marked`;
        const caption = isNaN(p.o) ? `${fmt(p.t)} s` : Math.abs(rel) < 0.02 ? "Release" : `${rel < 0 ? "−" : "+"}${fmt(Math.abs(rel))} s`;
        out.push({ label, caption, ...j });
      }
      await seek(v, release).catch(() => {});
      setFrames(out);
      setStatus(`${out.length} frames ready. Check they show your throw from start to finish.`);
    } catch (e) {
      setStatus(
        (e as Error).message === "small"
          ? "That video's resolution is too low. Try filming in higher quality."
          : "This browser couldn't pick frames from that video. Try another file, or a few photos instead.",
      );
    } finally {
      setBusy("");
    }
  }

  async function analyze() {
    if (!frames.length || busy) return;
    setBusy("analyzing");
    setResult(null);
    setStatus("Analyzing your throw. This usually takes 20 to 60 seconds...");
    try {
      const r = await fetch("/api/form-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ throwType, hand, shot, note, source, frames: frames.map((f) => ({ label: f.label, data: f.data })) }),
      });
      const j = await r.json().catch(() => ({}));
      if (j.usage) setUsage(j.usage);
      if (!r.ok || !j.check) {
        setStatus(j.error ?? "Something went wrong. Please try again.");
        return;
      }
      setResult(j.check);
      setStatus("Done. This form check is saved to your dashboard.");
    } catch {
      setStatus("Couldn't reach FlightPath. Check your connection and try again.");
    } finally {
      setBusy("");
    }
  }

  const left = usage ? usage.remaining : null;
  const outOfChecks = left === 0;

  return (
    <div className="wrap aigrid">
      <div>
        <h2>Get a form check without booking a session</h2>
        <p className="sub">
          Drop in a short video of one throw. You get written feedback against the same cues I coach, for much less than a session.
        </p>
        <ul className="tips">
          <li>Film from the side with your whole body in frame, in good light. A few seconds of one throw is plenty.</li>
          <li>Your video stays on your device. Only a few still frames from it are sent for analysis.</li>
          <li>The feedback is automated and based on the cues above. It is not a replacement for a coach watching you in person.</li>
          <li>Player members get 3 form checks a day and Pro members get 10. Your results are saved to your dashboard.</li>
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
            <select id="throwType" value={throwType} onChange={(e) => { setThrowType(e.target.value as typeof throwType); setResult(null); }}>
              <option value="backhand">Backhand</option>
              <option value="forehand">Forehand</option>
              <option value="hammer">Hammer</option>
            </select>
          </label>
          <label className="fld" htmlFor="hand">
            Throwing hand
            <select id="hand" value={hand} onChange={(e) => { setHand(e.target.value as typeof hand); setResult(null); }}>
              <option value="right">Right</option>
              <option value="left">Left</option>
            </select>
          </label>
          <label className="fld fc-shot" htmlFor="shot">
            <span>Shot you were going for <span className="note">(optional)</span></span>
            <select id="shot" value={shot} onChange={(e) => { setShot(e.target.value as Shot); setResult(null); }}>
              {SHOTS.map((s) => <option key={s} value={s}>{SHOT_LABEL[s]}</option>)}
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
          <span>or tap to choose a video (or {FRAME_RULES.min}–{FRAME_RULES.max} photos in order)</span>
          <input id="clip" type="file" accept="video/*,image/jpeg,image/png,image/webp" multiple onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
        </label>

        {videoUrl && (
          <div className="fc-video">
            <video ref={videoRef} src={videoUrl} muted playsInline preload="auto" onLoadedMetadata={onLoaded} />
            {duration > 0 && (
              <>
                <label className="fld" htmlFor="release">
                  Release point: {fmt(release)} s
                  <input
                    id="release" type="range" min={0} max={duration} step={0.01} value={release}
                    onChange={(e) => moveRelease(Number(e.target.value))} disabled={!!busy}
                  />
                </label>
                <p className="note">Slide until the picture shows the disc just leaving your hand. Frames are taken from about a second before to a second after.</p>
                <button className="btn ghost" type="button" id="pickFrames" onClick={pickFrames} disabled={!!busy}>
                  {frames.length ? "Pick frames again" : "Pick frames around this moment"}
                </button>
              </>
            )}
          </div>
        )}

        {frames.length > 0 && (
          <div className="frames fc-thumbs" id="frames">
            {frames.map((f, i) => (
              <figure key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt={`Frame ${i + 1}: ${f.label}`} />
                <figcaption>{i + 1} · {f.caption}</figcaption>
              </figure>
            ))}
          </div>
        )}

        {frames.length > 0 && (
          <>
            <label className="fld" htmlFor="fcnote">
              <span>Anything you want me to look at? <span className="note">(optional)</span></span>
              <textarea id="fcnote" rows={2} maxLength={FRAME_RULES.noteMax} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: my backhands keep floating" />
            </label>
            <p className="note fc-disclose" id="fcDisclose">
              <strong>Before you analyze:</strong> these {frames.length} still frames, your throw type, throwing hand, intended shot and note are sent to
              Anthropic&rsquo;s Claude AI, an outside service, to produce the feedback. Your video is not uploaded. FlightPath saves only the
              written feedback and its date to your dashboard; the frames are not stored.
            </p>
          </>
        )}

        <div className="row">
          <button className="btn" id="analyze" type="button" disabled={!!busy || !frames.length || outOfChecks} onClick={analyze} aria-describedby="fcDisclose">
            {busy === "analyzing" ? "Analyzing..." : "Analyze my throw"}
          </button>
          {usage && (
            <span className="note" id="fcUsage">
              {left} of {usage.limit} form checks left today
            </span>
          )}
        </div>
        <p className="note" id="status" aria-live="polite">{status}</p>
        {result && (
          <div className="out" id="out" aria-live="polite">
            <FormCheckResult check={result} />
          </div>
        )}
      </div>
    </div>
  );
}
