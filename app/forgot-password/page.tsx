import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/PasswordResetForms";

export const metadata: Metadata = { title: "Reset your password · FlightPath" };

export default function ForgotPasswordPage() {
  return (
    <main>
      <section className="authpage">
        <div className="wrap">
          <h1>Forgot your password?</h1>
          <p className="sub">Enter the email you signed up with and we&rsquo;ll send you a link to choose a new password.</p>
          <ForgotPasswordForm />
        </div>
      </section>
    </main>
  );
}
