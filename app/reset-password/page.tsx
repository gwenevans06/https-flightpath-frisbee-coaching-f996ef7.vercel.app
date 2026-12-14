import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/PasswordResetForms";

export const metadata: Metadata = { title: "Choose a new password · FlightPath" };

/* The emailed reset link lands here with ?token=... (or ?error=INVALID_TOKEN if it's expired or used). */
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return (
    <main>
      <section className="authpage">
        <div className="wrap">
          {token && !error ? (
            <>
              <h1>Choose a new password</h1>
              <p className="sub">Pick something you haven&rsquo;t used for FlightPath before.</p>
              <ResetPasswordForm token={token} />
            </>
          ) : (
            <>
              <h1>That link didn&rsquo;t work</h1>
              <p className="sub">Password reset links expire after 1 hour and can only be used once. Request a new one and we&rsquo;ll email it to you.</p>
              <p className="row authactions">
                <Link className="btn" href="/forgot-password">Request a new link</Link>
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
