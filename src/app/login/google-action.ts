"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { googleEnabled } from "@/lib/google";

/** Starts Google sign-in. A person not on the active roster comes back with ?error=. */
export async function signInWithGoogle() {
  if (!googleEnabled()) redirect("/login");
  const res = await auth.api.signInSocial({
    body: { provider: "google", callbackURL: "/", errorCallbackURL: "/login?error=not-on-roster" },
    headers: await headers(),
  });
  if (!res?.url) redirect("/login?error=google");
  redirect(res.url);
}
