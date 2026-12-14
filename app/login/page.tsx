import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Log in · FlightPath" };

export default async function LoginPage() {
  if (await getSession()) redirect("/dashboard");
  return (
    <main>
      <section className="authpage">
        <div className="wrap">
          <h1>Log in</h1>
          <p className="sub">Welcome back. Log in to see your dashboard and form checks.</p>
          <AuthForm mode="login" />
        </div>
      </section>
    </main>
  );
}
