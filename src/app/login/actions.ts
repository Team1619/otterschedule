"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isDevLoginEnabled } from "@/lib/dev-login-guard";

/** Dev-only: sign in as a fake roster member. The endpoint re-checks the guard and the roster. */
export async function devSignIn(formData: FormData) {
  if (!isDevLoginEnabled()) redirect("/login");
  const personId = String(formData.get("personId") ?? "");
  // nextCookies() (in lib/auth.ts) copies the session cookie onto this response.
  // The dev-login endpoint exists only when isDevLoginEnabled(), so it is not in auth.api's type.
  const api = auth.api as unknown as { devLogin(opts: { body: { personId: string }; headers: Headers }): Promise<unknown> };
  await api.devLogin({ body: { personId }, headers: await headers() });
  redirect("/");
}
