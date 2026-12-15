"use client";

/*
 * Membership buttons. They only ask the server to start a Stripe Checkout (or open the billing
 * portal); the server decides everything, and membership changes only after Stripe confirms.
 */
import { useState } from "react";
import { PLAN_INFO, type PaidPlan } from "@/lib/billing/plans";

export type PlanButtonState = {
  paymentsOpen: boolean;
  signedIn: boolean;
  current: "visitor" | PaidPlan;
  subscribed: boolean; // has a Stripe subscription that still gives access
  granted: boolean; // access given by FlightPath (demo / grader), not paid
};

async function go(path: string, body: unknown, setError: (s: string) => void, setBusy: (b: boolean) => void) {
  setBusy(true);
  setError("");
  try {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && typeof j.url === "string" && /^https:\/\/|^http:\/\/localhost/.test(j.url)) {
      window.location.assign(j.url);
      return;
    }
    setError(j.error ?? "Something went wrong. Please try again.");
  } catch {
    setError("Couldn't reach FlightPath. Check your connection and try again.");
  }
  setBusy(false);
}

export function ManageBillingButton({ label = "Manage subscription", ghost = false }: { label?: string; ghost?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button className={ghost ? "btn ghost" : "btn"} type="button" disabled={busy} onClick={() => go("/api/billing/portal", {}, setError, setBusy)}>
        {busy ? "Opening..." : label}
      </button>
      {error && <span className="mistake plan-error" role="alert">{error}</span>}
    </>
  );
}

export default function PlanButton({ plan, state }: { plan: PaidPlan; state: PlanButtonState }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const info = PLAN_INFO[plan];

  if (!state.paymentsOpen) {
    return <a className="btn" data-join={plan} href="#book">Ask about {info.name}</a>;
  }
  if (!state.signedIn) {
    return <a className="btn" data-join={plan} href="/signup">Join {info.name}</a>;
  }
  if (state.current === plan || (state.granted && state.current === "pro")) {
    return (
      <p className="plan-current">
        <span className="badge" data-plan={state.current}>Your plan</span>
        {state.subscribed && <> <a href="/dashboard">Manage</a></>}
      </p>
    );
  }
  if (state.subscribed) {
    const verb = plan === "pro" ? "Upgrade to" : "Switch to";
    return (
      <>
        <button className="btn" type="button" data-join={plan} disabled={busy} onClick={() => go("/api/billing/portal", {}, setError, setBusy)}>
          {busy ? "Opening..." : `${verb} ${info.name}`}
        </button>
        {error && <span className="mistake plan-error" role="alert">{error}</span>}
      </>
    );
  }
  return (
    <>
      <button className="btn" type="button" data-join={plan} disabled={busy} onClick={() => go("/api/billing/checkout", { plan }, setError, setBusy)}>
        {busy ? "Opening checkout..." : `Join ${info.name}`}
      </button>
      {error && <span className="mistake plan-error" role="alert">{error}</span>}
    </>
  );
}
