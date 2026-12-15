"use client";

import { useState } from "react";

/* TEMPORARY: $1 trial session button (class assignment). The server sets the price. */
export default function TrialButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/trial/checkout", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (r.ok && typeof j.url === "string" && /^https:\/\/checkout\.stripe\.com\/|^http:\/\/localhost:\d+\//.test(j.url)) {
        window.location.assign(j.url);
        return;
      }
      setError(j.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Couldn't reach FlightPath. Check your connection and try again.");
    }
    setBusy(false);
  }
  return (
    <>
      <button className="btn" type="button" id="trialBuy" disabled={busy} onClick={go}>
        {busy ? "Opening checkout..." : "Pay $1 for a trial session"}
      </button>
      {error && <p className="mistake" role="alert">{error}</p>}
    </>
  );
}
