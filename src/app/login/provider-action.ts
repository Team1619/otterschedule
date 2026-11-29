"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth, isActiveProvider } from "@/lib/sign-in/runtime";

/** Starts sign-in with one of the providers on the sign-in page. Off-roster people come back with ?error=. */
export async function signInWithProvider(formData: FormData) {
  const provider = String(formData.get("provider") ?? "");
  if (!(await isActiveProvider(provider))) redirect("/login");
  const auth = await getAuth();
  const res = await auth.api
    .signInSocial({
      body: { provider, callbackURL: "/", errorCallbackURL: "/login?error=not-on-roster" },
      headers: await headers(),
    })
    .catch((e: unknown) => {
      console.warn(`Sign-in with ${provider} did not start:`, e instanceof Error ? e.message : e);
      return null;
    });
  if (!res?.url) redirect(`/login?error=provider`);
  redirect(res.url);
}
