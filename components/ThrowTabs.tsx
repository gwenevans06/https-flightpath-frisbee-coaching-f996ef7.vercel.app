"use client";

import { useRef, useState } from "react";

/*
 * Tab switching only. The panel contents are built on the server (ThrowLessons),
 * which decides what this visitor is allowed to see. This file contains no lesson text.
 */
export default function ThrowTabs({
  tabs,
  panels,
}: {
  tabs: { id: string; name: string }[];
  panels: React.ReactNode[];
}) {
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!n) return;
    const next = (i + n + tabs.length) % tabs.length;
    setSelected(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <>
      <div role="tablist" aria-label="Throw types">
        {tabs.map((t, i) => (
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
      {tabs.map((t, i) => (
        <div className="panel" id={"p-" + t.id} role="tabpanel" aria-labelledby={"tab-" + t.id} hidden={selected !== i} key={t.id}>
          {panels[i]}
        </div>
      ))}
    </>
  );
}
