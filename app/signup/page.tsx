import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Create an account · FlightPath" };

export default async function SignupPage() {
  if (await getSession()) redirect("/dashboard");
  return (
    <main>
      <section className="authpage">
        <div className="wrap">
          <h1>Create your account</h1>
          <p className="sub">Start free as a Visitor. You can move up to Player or Pro whenever you want.</p>
          <AuthForm mode="signup" />
        </div>
      </section>
    </main>
  );
}
