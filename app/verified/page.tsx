import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Email confirmation · FlightPath" };

/* Email confirmation links land here (Better Auth adds ?error=... if the link was bad). */
export default async function VerifiedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const session = error ? null : await getSession();

  return (
    <main>
      <section className="authpage">
        <div className="wrap">
          {error ? (
            <>
              <h1>That link didn&rsquo;t work</h1>
              <p className="sub">
                {error === "TOKEN_EXPIRED"
                  ? "Confirmation links expire after 1 hour, and this one has expired."
                  : "This confirmation link is invalid or has already been used."}{" "}
                Log in with your email and password and we&rsquo;ll send you a fresh link.
              </p>
              <p className="row authactions">
                <Link className="btn" href="/login">Log in to get a new link</Link>
              </p>
            </>
          ) : (
            <>
              <h1>Your email is confirmed</h1>
              <p className="sub">
                {session ? `Thanks, ${session.user.name.split(" ")[0]}. Your FlightPath account is ready.` : "Your FlightPath account is ready. Log in to get started."}
              </p>
              <p className="row authactions">
                <Link className="btn" href={session ? "/dashboard" : "/login"}>{session ? "Go to my dashboard" : "Log in"}</Link>
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
