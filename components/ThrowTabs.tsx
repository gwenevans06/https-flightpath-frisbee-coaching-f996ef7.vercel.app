"use client";

import { useRef, useState } from "react";
import { Level } from "./TierProvider";

type Tip = { label: string; text: string };
type ThrowInfo = {
  id: "backhand" | "forehand" | "hammer";
  name: string;
  grip: string;
  mistake: string;
  cues: string[];
  player: { teaser: string; fixes: Tip[]; plan: string[] };
  pro: { teaser: string; further: Tip[] };
};

const THROWS: ThrowInfo[] = [
  {
    id: "backhand",
    name: "Backhand",
    grip: "Index finger along the rim, thumb on top, remaining fingers curled under the edge. Hold it firmly enough that it doesn’t slip, loosely enough that your wrist can snap.",
    mistake: "throwing with only the arm. If your back foot never pivots, the disc wobbles and floats.",
    cues: [
      "Turn your shoulders to the target before you reach back.",
      "Step out with the foot opposite your throwing arm, toes pointing at the target.",
      "Pull the disc across your chest with the elbow leading, not the hand.",
      "Snap the wrist at the end and finish with your fingers pointing where the disc should go.",
    ],
    player: {
      teaser: "Fixes for the three most common backhand faults, plus a four-week drill plan.",
      fixes: [
        { label: "Wobbling disc:", text: "you are releasing before the wrist snaps. Hold the pull a beat longer and finish with your fingers pointing at the target." },
        { label: "Floating throw:", text: "the nose is tipped up at release. Keep the disc level through the pull and release it flat." },
        { label: "Drifting off line:", text: "check the disc angle at release. Start with the outside edge slightly down, then adjust a little at a time." },
      ],
      plan: [
        "Pivot and grip at 10 meters. Ten clean throws a session.",
        "Add the step at 15 meters and film one throw each session.",
        "Throw flat, hyzer, and inside-out at 20 meters, aiming at a cone.",
        "Throw off a fake, pivoting out and releasing with a partner pressuring you.",
      ],
    },
    pro: {
      teaser: "Lines around a mark, more power, and a coach review of your video.",
      further: [
        { label: "Around the mark:", text: "release a low hyzer to curve the disc around a defender and back toward your receiver." },
        { label: "More power:", text: "lengthen the pull and rotate your hips before your arm. Power comes from the legs and hips first." },
        { label: "On the move:", text: "practice releasing while stepping, since most game throws do not start from a stand-still." },
      ],
    },
  },
  {
    id: "forehand",
    name: "Forehand",
    grip: "Index and middle fingers together under the rim, thumb on top, pinching the edge. Your fingers steer and your wrist supplies the spin.",
    mistake: "letting the elbow flare out. It tips the nose up and the disc floats short of the target.",
    cues: [
      "Stand side-on to the target with your elbow close to your ribs.",
      "Lead with the elbow, then whip the forearm through.",
      "Keep the wrist loose until the moment of release.",
      "Finish with your throwing hand pointing at the target.",
    ],
    player: {
      teaser: "Fixes for the three most common forehand faults, plus a four-week drill plan.",
      fixes: [
        { label: "Flared elbow:", text: "the nose tips up and the disc floats short. Keep your elbow close to your ribs until the forearm whips through." },
        { label: "Wobble:", text: "a tight grip stops the wrist from snapping. Loosen your hold until the moment of release." },
        { label: "Landing short:", text: "you are stopping the throw early. Follow through until your hand points at the target." },
      ],
      plan: [
        "Grip and wrist flick at 5 meters, no arm swing.",
        "Add the elbow and forearm at 10 meters.",
        "Full motion at 15 meters, aiming at a cone.",
        "Vary the release angle at 20 meters and note where each one lands.",
      ],
    },
    pro: {
      teaser: "Curving forehands, more power, and a coach review of your video.",
      further: [
        { label: "Inside-out curve:", text: "tilt the disc so the outside edge is high at release to bend the flight back toward the middle." },
        { label: "More power:", text: "turn your hips toward the target before the elbow leads, then let the forearm whip through." },
        { label: "Low break:", text: "throw a flat, low forehand to get around a mark without giving the defender a read." },
      ],
    },
  },
  {
    id: "hammer",
    name: "Hammer",
    grip: "Hold it like a forehand, but with the disc raised above your shoulder and tilted about 45 degrees. The disc flips over in flight, so a clean tilt at release matters more than power.",
    mistake: "releasing too early. The disc tumbles and drops instead of gliding.",
    cues: [
      "Reach back behind your head, elbow bent, disc tilted.",
      "Step toward the target and rotate your torso as you bring the elbow forward.",
      "Chop down and forward, snapping the wrist at release.",
      "Aim higher than feels natural. The disc arcs, then drops.",
    ],
    player: {
      teaser: "Fixes for the three most common hammer faults, plus a four-week drill plan.",
      fixes: [
        { label: "Tumbling disc:", text: "you are releasing too early. Wait until your elbow has come forward, then snap." },
        { label: "Disc does not flip:", text: "the tilt is too flat. Raise the disc to about 45 degrees before the chop." },
        { label: "Landing short:", text: "aim higher than feels natural. The hammer arcs up and then drops." },
      ],
      plan: [
        "Grip and tilt at 8 meters, focusing only on a clean flip.",
        "Aim high at 12 meters and watch the arc.",
        "Hit a target at 15 meters, adjusting the tilt one step at a time.",
        "Throw to a moving partner at 20 meters.",
      ],
    },
    pro: {
      teaser: "Wind, arcs, game use, and a coach review of your video.",
      further: [
        { label: "Wind:", text: "the hammer is sensitive to wind. Into a headwind, lower the arc. With a tailwind, aim higher and expect extra distance." },
        { label: "Tilt control:", text: "a steeper tilt makes a taller, shorter arc. A shallower tilt flies flatter and farther." },
        { label: "In a game:", text: "use it to go over a defender or a stack when a flat throw would be blocked." },
      ],
    },
  },
];

function Tips({ items }: { items: Tip[] }) {
  return (
    <ul>
      {items.map((t) => (
        <li key={t.label}>
          <strong>{t.label}</strong> {t.text}
        </li>
      ))}
    </ul>
  );
}

export default function ThrowTabs() {
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!n) return;
    const next = (i + n + THROWS.length) % THROWS.length;
    setSelected(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <>
      <div role="tablist" aria-label="Throw types">
        {THROWS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            role="tab"
            id={"tab-" + t.id}
            aria-controls={"p-" + t.id}
            aria-selected={selected === i}
            tabIndex={selected === i ? 0 : -1}
            onClick={() => setSelected(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.name}
          </button>
        ))}
      </div>
      {THROWS.map((t, i) => (
        <div className="panel" id={"p-" + t.id} role="tabpanel" aria-labelledby={"tab-" + t.id} hidden={selected !== i} key={t.id}>
          <div>
            <h3>Grip</h3>
            <p>{t.grip}</p>
            <div className="mistake">
              <strong>Common mistake:</strong> {t.mistake}
            </div>
          </div>
          <div>
            <h3>Cues</h3>
            <ol>
              {t.cues.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ol>
          </div>
          <div className="levels">
            <Level need={2} title="Level 2: Player" teaser={t.player.teaser} unlockLabel="Unlock with Player">
              <div>
                <h4>Fix the fault</h4>
                <Tips items={t.player.fixes} />
              </div>
              <div>
                <h4>Four-week plan</h4>
                <ol>
                  {t.player.plan.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ol>
              </div>
            </Level>
            <Level need={3} title="Level 3: Pro" teaser={t.pro.teaser} unlockLabel="Unlock with Pro">
              <div>
                <h4>Go further</h4>
                <Tips items={t.pro.further} />
              </div>
              <div>
                <h4>Coach review</h4>
                <p>Send me a video of your {t.id} and I will review it and tell you the one thing to change first.</p>
              </div>
            </Level>
          </div>
        </div>
      ))}
    </>
  );
}
