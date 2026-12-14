"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";

/** The last menu link: "Log in" for visitors, "Dashboard" once signed in. */
export default function AuthNav() {
  const { data: session } = authClient.useSession();
  return session ? <Link href="/dashboard">Dashboard</Link> : <Link href="/login">Log in</Link>;
}
