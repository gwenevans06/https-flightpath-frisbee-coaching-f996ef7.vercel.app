import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authOptions } from "./auth-options";

/** The server-side auth instance. Only import this from server code. */
export const auth = betterAuth({
  ...authOptions,
  plugins: [nextCookies()],
});

/** Returns the signed-in user's session, or null if nobody is signed in. */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** For protected pages: returns the session, or sends the visitor to the login page. */
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}
