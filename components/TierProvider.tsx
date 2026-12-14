"use client";

import { createContext, useContext, useState } from "react";

/** 1 = Visitor, 2 = Player, 3 = Pro. Later this will come from the signed-in user's subscription. */
export type Tier = 1 | 2 | 3;

const TierContext = createContext<{ tier: Tier; setTier: (t: Tier) => void }>({
  tier: 1,
  setTier: () => {},
});

export function TierProvider({ children }: { children: React.ReactNode }) {
  const [tier, setTier] = useState<Tier>(1);
  return <TierContext.Provider value={{ tier, setTier }}>{children}</TierContext.Provider>;
}

export function useTier() {
  return useContext(TierContext);
}

const TIERS: { tier: Tier; label: string }[] = [
  { tier: 1, label: "Visitor" },
  { tier: 2, label: "Player" },
  { tier: 3, label: "Pro" },
];

export function PreviewBar() {
  const { tier, setTier } = useTier();
  return (
    <div className="previewbar">
      <div className="wrap">
        <span>Preview membership levels:</span>
        <div className="seg" id="tierSeg" role="group" aria-label="Preview as">
          {TIERS.map((t) => (
            <button
              key={t.tier}
              type="button"
              aria-pressed={tier === t.tier}
              data-tier={t.tier}
              onClick={() => setTier(t.tier)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A locked/unlocked content block (the "Level 2: Player" / "Level 3: Pro" cards). */
export function Level({
  need,
  title,
  teaser,
  unlockLabel,
  children,
}: {
  need: Tier;
  title: string;
  teaser: string;
  unlockLabel: string;
  children: React.ReactNode;
}) {
  const { tier } = useTier();
  const open = tier >= need;
  return (
    <div className={open ? "level open" : "level"} data-need={need}>
      <header>
        <h3>{title}</h3>
        <span className="badge">{open ? "Unlocked" : "Locked"}</span>
      </header>
      <p className="teaser">{teaser}</p>
      <p className="gate" hidden={open}>
        <a className="btn" href="#membership">
          {unlockLabel}
        </a>
      </p>
      <div className="content" hidden={!open}>
        {children}
      </div>
    </div>
  );
}
