"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

/** Step 1: ask for a reset link. Always shows the same message, so it never reveals whether an email has an account. */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: "/reset-password" });
    setBusy(false);
    if (error?.status === 429) return setError("Too many requests. Please wait a minute and try again.");
    if (error && error.status !== 400) return setError("Something went wrong. Please try again.");
    if (error) return setError("Please enter a valid email address.");
    setSent(true);
  }

  if (sent) {
    return (
      <div className="notice" role="status">
        <h2>Check your email</h2>
        <p>
          If there&rsquo;s a FlightPath account for <strong>{email.trim()}</strong>, we&rsquo;ve sent it a link to choose a new password.
          The link expires in 1 hour.
        </p>
        <p className="note">Can&rsquo;t find it? Check your spam or promotions folder.</p>
        <p className="authswitch">
          <Link href="/login">Back to log in</Link>
        </p>
      </div>
    );
  }

  return (
    <>
      <form className="book" onSubmit={onSubmit}>
        <label>
          Email
          <input type="email" name="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {error && (
          <p className="mistake" role="alert">
            {error}
          </p>
        )}
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Sending..." : "Send reset link"}
        </button>
      </form>
      <p className="sub authswitch">
        Remembered it? <Link href="/login">Log in</Link>
      </p>
    </>
  );
}

/** Step 2: choose a new password (the page is opened from the emailed link). */
export function ResetPasswordForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("password"));
    if (newPassword !== f.get("confirm")) return setError("The two passwords don't match.");
    setBusy(true);
    setError("");
    const { error } = await authClient.resetPassword({ newPassword, token });
    setBusy(false);
    if (!error) return setDone(true);
    if (error.code?.includes("PASSWORD_TOO_SHORT")) return setError("Your password needs at least 8 characters.");
    if (error.code?.includes("INVALID_TOKEN") || error.status === 400)
      return setError("This reset link has expired or was already used. Please request a new one.");
    setError("Something went wrong. Please try again.");
  }

  if (done) {
    return (
      <div className="notice" role="status">
        <h2>Your password has been changed</h2>
        <p>For your security, you&rsquo;ve been logged out on all devices. Log in with your new password.</p>
        <p className="row authactions">
          <Link className="btn" href="/login">Log in</Link>
        </p>
      </div>
    );
  }

  return (
    <>
      <form className="book" onSubmit={onSubmit}>
        <label>
          New password
          <input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </label>
        <label>
          Confirm new password
          <input name="confirm" type="password" required minLength={8} autoComplete="new-password" />
        </label>
        <p className="note">At least 8 characters.</p>
        {error && (
          <p className="mistake" role="alert">
            {error} {error.includes("request a new one") && <Link href="/forgot-password">Request a new link</Link>}
          </p>
        )}
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Saving..." : "Save new password"}
        </button>
      </form>
    </>
  );
}
