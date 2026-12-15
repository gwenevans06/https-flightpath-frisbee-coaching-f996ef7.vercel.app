"use client";
import { useEffect } from "react";

/** When a link like /#drill-pivot points at a closed drill, open it so the member sees the steps. */
export default function OpenDrillFromLink() {
  useEffect(() => {
    const open = () => {
      const el = location.hash.startsWith("#drill-") ? document.getElementById(location.hash.slice(1)) : null;
      if (el instanceof HTMLDetailsElement) el.open = true;
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return null;
}
