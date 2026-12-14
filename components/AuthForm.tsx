"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

/** Where email-confirmation links send people. */
const VERIFIED_URL = "/verified";

/** `demo` is only passed in by the server in the test environment (local + previews), never on the live site. */
export default function AuthForm({ mode, demo }: { mode: "login" | "signup"; demo?: { email: string; password: string } }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // "checkEmail": account created, waiting for the verification link.
  // "unverified": tried to log in before confirming the email.
  const [notice, setNotice] = useState<"" | "checkEmail" | "unverified">("");
  const [resent, setResent] = useState("");
  const isSignup = mode === "signup";

  async function resend() {
    setResent("sending");
    await authClient.sendVerificationEmail({ email: email.trim(), callbackURL: VERIFIED_URL });
    setResent("sent");
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    if (isSignup && f.get("password") !== f.get("confirm")) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    const { error } = isSignup
      ? await authClient.signUp.email({
          name: String(f.get("name")).trim(),
          email: email.trim(),
          password,
          callbackURL: VERIFIED_URL,
        })
      : await authClient.signIn.email({
          email: email.trim(),
          password,
          // Better Auth sends successful logins here, and also uses it in the fresh
          // confirmation link it emails when an unverified account tries to log in.
          callbackURL: "/dashboard",
        });
    if (error) {
      setBusy(false);
      if (error.code === "EMAIL_NOT_VERIFIED") {
        setNotice("unverified");
        return;
      }
      setError(friendly(error, isSignup));
      return;
    }
    if (isSignup) {
      // New accounts must confirm their email before logging in.
      setBusy(false);
      setNotice("checkEmail");
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  if (notice === "checkEmail") {
    return (
      <div className="notice" role="status">
        <h2>Check your email</h2>
        <p>
          We sent a link to <strong>{email.trim()}</strong>. Click it to confirm your email address and finish creating your account.
          The link expires in 1 hour.
        </p>
        <p className="note">Can&rsquo;t find it? Check your spam or promotions folder.</p>
        <p className="row">
          <button type="button" className="btn ghost" onClick={resend} disabled={resent === "sending"}>
            {resent === "sent" ? "Sent again" : resent === "sending" ? "Sending..." : "Send the link again"}
          </button>
        </p>
      </div>
    );
  }

  return (
    <>
      {notice === "unverified" && (
        <div className="mistake notice-inline" role="alert">
          <p>
            <strong>Please confirm your email first.</strong> We&rsquo;ve just sent a new confirmation link to {email.trim()}. Click it, then come back and log in.
          </p>
          <button type="button" className="btn ghost" onClick={resend} disabled={resent === "sending"}>
            {resent === "sent" ? "Sent again" : resent === "sending" ? "Sending..." : "Send another link"}
          </button>
        </div>
      )}
      <form className="book" onSubmit={onSubmit} noValidate={false}>
        {isSignup && (
          <label>
            Your name
            <input name="name" required autoComplete="name" maxLength={80} />
          </label>
        )}
        <label>
          Email
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            minLength={isSignup ? 8 : undefined}
            autoComplete={isSignup ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {!isSignup && (
          <p className="forgot">
            <Link href="/forgot-password">Forgot your password?</Link>
          </p>
        )}
        {isSignup && (
          <label>
            Confirm password
            <input name="confirm" type="password" required minLength={8} autoComplete="new-password" />
          </label>
        )}
        {isSignup && <p className="note">At least 8 characters.</p>}
        {error && (
          <p className="mistake" role="alert">
            {error}
          </p>
        )}
        <button className="btn" type="submit" disabled={busy}>
          {busy ? (isSignup ? "Creating account..." : "Logging in...") : isSignup ? "Create account" : "Log in"}
        </button>
      </form>

      <p className="sub authswitch">
        {isSignup ? (
          <>Already have an account? <Link href="/login">Log in</Link></>
        ) : (
          <>New to FlightPath? <Link href="/signup">Create an account</Link></>
        )}
      </p>

      {!isSignup && demo && (
        <div className="demo">
          <p>
            <strong>Just looking around?</strong> Use the demo account: <code>{demo.email}</code> / <code>{demo.password}</code>
          </p>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setEmail(demo.email);
              setPassword(demo.password);
            }}
          >
            Fill in demo account
          </button>
        </div>
      )}
    </>
  );
}

function friendly(error: { message?: string; status?: number; code?: string }, isSignup: boolean) {
  const code = error.code ?? "";
  if (code.includes("USER_ALREADY_EXISTS")) return "An account with that email already exists. Try logging in instead.";
  if (code.includes("INVALID_EMAIL_OR_PASSWORD") || error.status === 401) return "That email and password don't match. Please try again.";
  if (code.includes("PASSWORD_TOO_SHORT")) return "Your password needs at least 8 characters.";
  if (code.includes("INVALID_EMAIL")) return "Please enter a valid email address.";
  if (error.status === 429) return "Too many attempts. Please wait a minute and try again.";
  return error.message || (isSignup ? "We couldn't create your account. Please try again." : "We couldn't log you in. Please try again.");
}
