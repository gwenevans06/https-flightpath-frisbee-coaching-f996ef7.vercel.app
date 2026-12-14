"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type ThrowType = "backhand" | "forehand";

// Same geometry as the original site: start point, target, and pixels per meter.
const SX = 400, SY = 392, TX = 400, TY = 110, M = 8;

function geom(power: number, angle: number, type: ThrowType) {
  const L = 40 + power * 28;
  const a = angle;
  const dir = type === "backhand" ? -1 : 1;
  const drift = dir * a * L * 0.012;
  const d =
    "M" + SX + "," + SY +
    " C" + (SX + drift * 0.08) + "," + (SY - L * 0.45) +
    " " + (SX + drift * 0.55) + "," + (SY - L * 0.8) +
    " " + (SX + drift) + "," + (SY - L);
  return { L, a, drift, d, ex: SX + drift, ey: SY - L };
}

function readout(g: ReturnType<typeof geom>) {
  const dx = (g.ex - TX) / M, dy = (TY - g.ey) / M;
  const a = Math.abs(g.a);
  const side = Math.abs(dx) < 2 ? "" : Math.abs(Math.round(dx)) + " m " + (dx < 0 ? "left" : "right");
  const len = Math.abs(dy) < 2 ? "" : Math.abs(Math.round(dy)) + " m " + (dy > 0 ? "short" : "long");
  const result = !side && !len ? "On target." : "Lands " + [len, side].filter(Boolean).join(", ") + " of the target.";
  const hint =
    a >= 14
      ? "Steep angles bend the flight hard, so use them when you need to curve around a defender."
      : a < 1
        ? "A flat release flies straightest, but any wrist wobble shows up as drift."
        : "A little hyzer keeps the disc stable and gives it a gentle curve.";
  return {
    angleLabel: a < 1 ? "flat" : a + "° " + (g.a > 0 ? "hyzer" : "anhyzer"),
    powerLabel: Math.round(g.L / M) + " m",
    result,
    hint,
  };
}

export default function Simulator() {
  const [type, setType] = useState<ThrowType>("backhand");
  const [power, setPower] = useState(6.5);
  const [angle, setAngle] = useState(6);

  const previewRef = useRef<SVGPathElement>(null);
  const trailRef = useRef<SVGPathElement>(null);
  const discRef = useRef<SVGGElement>(null);
  const raf = useRef(0);
  const busy = useRef(false);

  const g = geom(power, angle, type);
  const r = readout(g);

  const place = useCallback((len: number) => {
    const P = previewRef.current, D = discRef.current;
    if (!P || !D) return;
    const pt = P.getPointAtLength(len), q = P.getPointAtLength(Math.max(0, len - 2));
    const ang = (Math.atan2(pt.y - q.y, pt.x - q.x) * 180) / Math.PI;
    D.setAttribute("transform", "translate(" + pt.x + " " + pt.y + ") rotate(" + ang * 0.15 + ")");
  }, []);

  const reset = useCallback(() => {
    cancelAnimationFrame(raf.current);
    busy.current = false;
    const T = trailRef.current;
    if (T) {
      T.setAttribute("d", "");
      T.style.strokeDasharray = "";
    }
    place(0);
  }, [place]);

  // Whenever a control changes, clear the old flight and put the disc back at the start.
  useEffect(() => {
    reset();
  }, [power, angle, type, reset]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function fly() {
    reset();
    const P = previewRef.current, T = trailRef.current;
    if (!P || !T || busy.current) return;
    const len = P.getTotalLength();
    T.setAttribute("d", g.d);
    if (matchMedia("(prefers-reduced-motion:reduce)").matches) {
      T.style.strokeDasharray = "";
      place(len);
      return;
    }
    busy.current = true;
    T.style.strokeDasharray = String(len);
    let t0: number | null = null;
    const dur = 1500;
    const step = (t: number) => {
      if (t0 === null) t0 = t;
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 2);
      T.style.strokeDashoffset = String(len * (1 - e));
      place(len * e);
      if (k < 1) raf.current = requestAnimationFrame(step);
      else {
        busy.current = false;
        T.style.strokeDasharray = "";
      }
    };
    step(performance.now());
  }

  return (
    <div className="sim">
      <svg id="field" viewBox="0 0 800 420" role="img" aria-label="Top-down view of a field showing the flight path of a disc toward a target ring">
        <defs>
          <pattern id="stripes" width="800" height="70" patternUnits="userSpaceOnUse">
            <rect width="800" height="35" fill="var(--field)" />
            <rect y="35" width="800" height="35" fill="var(--field2)" />
          </pattern>
        </defs>
        <rect width="800" height="420" fill="url(#stripes)" />
        <g fill="none" stroke="var(--grass)" strokeWidth="3">
          <circle cx="400" cy="110" r="34" opacity=".9" />
          <circle cx="400" cy="110" r="16" opacity=".9" />
        </g>
        <text x="400" y="62" textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontWeight="700" fontSize="15" fill="var(--ink)">Target</text>
        <circle cx="400" cy="392" r="9" fill="var(--ink)" />
        <path ref={previewRef} id="preview" d={g.d} fill="none" stroke="var(--ink)" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" opacity=".55" />
        <path ref={trailRef} id="trail" fill="none" stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" />
        <g ref={discRef} id="disc" transform={`translate(${SX} ${SY}) rotate(0)`}>
          <ellipse rx="15" ry="6.5" fill="#FFC22E" stroke="#0F2A3F" strokeWidth="2.5" />
          <ellipse rx="7" ry="2.5" fill="none" stroke="#0F2A3F" strokeWidth="1.5" />
        </g>
      </svg>
      <div className="controls">
        <fieldset>
          <legend>Throw</legend>
          <div className="seg" id="type">
            {(["backhand", "forehand"] as const).map((t) => (
              <button key={t} type="button" aria-pressed={type === t} data-t={t} onClick={() => setType(t)}>
                {t === "backhand" ? "Backhand" : "Forehand"}
              </button>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="power">
            Power <output id="pOut">{r.powerLabel}</output>
          </label>
          <input type="range" id="power" min="3" max="10" step="0.5" value={power} onChange={(e) => setPower(parseFloat(e.target.value))} />
        </div>
        <div style={{ gridColumn: "1/-1" }}>
          <label htmlFor="angle">
            Release angle <output id="aOut">{r.angleLabel}</output>
          </label>
          <input type="range" id="angle" min="-20" max="20" step="1" value={angle} onChange={(e) => setAngle(Number(e.target.value))} />
        </div>
        <button className="throwbtn" id="go" type="button" onClick={fly}>
          Throw it
        </button>
      </div>
      <p className="read" id="read" aria-live="polite">
        <strong>{r.result}</strong> {r.hint}
      </p>
    </div>
  );
}
