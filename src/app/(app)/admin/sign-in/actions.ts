"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { loadAppSettings } from "@/lib/app-settings";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { validateProvider, type ProviderInput } from "@/lib/sign-in/providers";
import { seal } from "@/lib/sign-in/secret-box";

const str = (form: FormData, k: string) => String(form.get(k) ?? "");

function read(form: FormData): ProviderInput {
  return {
    kind: str(form, "kind"),
    slug: str(form, "slug"),
    label: str(form, "label"),
    icon: str(form, "icon"),
    style: str(form, "style"),
    clientId: str(form, "clientId"),
    clientSecret: str(form, "clientSecret"),
    discoveryUrl: str(form, "discoveryUrl"),
    authorizationUrl: str(form, "authorizationUrl"),
    tokenUrl: str(form, "tokenUrl"),
    userInfoUrl: str(form, "userInfoUrl"),
    scopes: str(form, "scopes") || "openid email profile",
    trustEmails: form.get("trustEmails") === "on",
    enabled: form.get("enabled") === "on",
  };
}

/** What the audit log keeps about a provider: never the secret, only whether one is set. */
const describe = (p: { kind: string; label: string; enabled: boolean; clientId: string; discoveryUrl: string | null; trustEmails: boolean }) => ({
  kind: p.kind,
  label: p.label,
  enabled: p.enabled,
  clientId: p.clientId,
  discoveryUrl: p.discoveryUrl,
  trustEmails: p.trustEmails,
});

function done(message: string): ActionState {
  revalidatePath("/admin", "layout");
  revalidatePath("/login");
  return { ok: true, message };
}

/** Adds a provider, or saves changes to one (hidden "original" holds its id). A blank secret keeps the saved one. */
export async function saveProvider(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const original = str(form, "original");
  const existing = original ? await prisma.authProvider.findUnique({ where: { slug: original } }) : null;
  if (original && !existing) return { ok: false, message: "That provider no longer exists." };
  const r = validateProvider(existing ? { ...read(form), kind: existing.kind, slug: existing.slug } : read(form), {
    creating: !existing,
    allowHttp: process.env.NODE_ENV !== "production",
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  const { clientSecret, ...data } = r.data;
  if (!existing && (await prisma.authProvider.findUnique({ where: { slug: data.slug } }))) {
    return { ok: false, message: data.kind === "GOOGLE" ? "Google is already set up: edit it below." : `The ID "${data.slug}" is taken.` };
  }
  let sealed: string | undefined;
  try {
    sealed = clientSecret ? seal(clientSecret, process.env.BETTER_AUTH_SECRET ?? "") : undefined;
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "The secret could not be stored." };
  }
  await prisma.$transaction(async (tx) => {
    const position = existing ? existing.position : ((await tx.authProvider.aggregate({ _max: { position: true } }))._max.position ?? 0) + 1;
    const saved = existing
      ? await tx.authProvider.update({ where: { slug: existing.slug }, data: { ...data, ...(sealed ? { clientSecretSealed: sealed } : {}) } })
      : await tx.authProvider.create({ data: { ...data, position, clientSecretSealed: sealed! } });
    await audit(tx, {
      actorId: viewer.id,
      entityType: "AuthProvider",
      entityId: saved.slug,
      action: existing ? "update" : "create",
      ...(existing ? { before: describe(existing) } : {}),
      after: { ...describe(saved), secret: sealed ? "replaced" : "kept" },
    });
  });
  return done(existing ? `${data.label} saved.` : `${data.label} added.`);
}

export async function moveProvider(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const slug = str(form, "slug");
  const step = str(form, "direction") === "up" ? -1 : 1;
  const all = await prisma.authProvider.findMany({ orderBy: [{ position: "asc" }, { label: "asc" }] });
  const i = all.findIndex((p) => p.slug === slug);
  const j = i + step;
  if (i < 0 || j < 0 || j >= all.length) return { ok: true };
  [all[i], all[j]] = [all[j], all[i]];
  await prisma.$transaction(all.map((p, n) => prisma.authProvider.update({ where: { slug: p.slug }, data: { position: n + 1 } })));
  return done("Order saved.");
}

export async function removeProvider(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const slug = str(form, "slug");
  const existing = await prisma.authProvider.findUnique({ where: { slug } });
  if (!existing) return { ok: true };
  await prisma.$transaction(async (tx) => {
    await tx.authProvider.delete({ where: { slug } });
    await audit(tx, { actorId: viewer.id, entityType: "AuthProvider", entityId: slug, action: "remove", before: describe(existing) });
  });
  return done(`${existing.label} removed.`);
}

/** Fetches an OpenID Connect provider's discovery document, so an admin can check the address before people try it. */
export async function checkDiscovery(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = await prisma.authProvider.findUnique({ where: { slug: str(form, "slug") } });
  if (!p?.discoveryUrl) return { ok: false, message: "This provider has no discovery URL to check." };
  try {
    const res = await fetch(p.discoveryUrl, { signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!res.ok) return { ok: false, message: `The discovery URL answered ${res.status}.` };
    const doc = (await res.json()) as { issuer?: string; authorization_endpoint?: string; token_endpoint?: string };
    if (!doc.authorization_endpoint || !doc.token_endpoint) return { ok: false, message: "The discovery document has no authorization or token endpoint." };
    return { ok: true, message: `Reached ${doc.issuer ?? new URL(p.discoveryUrl).host}.` };
  } catch (e) {
    return { ok: false, message: `Could not reach the discovery URL (${e instanceof Error ? e.message : "error"}).` };
  }
}

/**
 * Who can join: with it on, anyone who signs in with a verified team email gets straight in
 * (kinds and lead roles they ask for still go to the planners). Turning it on lets in
 * everyone waiting now.
 */
export async function setOpenJoining(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const openJoining = form.get("openJoining") === "on";
  const current = await loadAppSettings();
  const letIn = await prisma.$transaction(async (tx) => {
    await tx.appSettings.upsert({
      where: { id: 1 },
      update: { openJoining },
      // The first save keeps the server's settings that live on the same row.
      create: { id: 1, openJoining, plannersWebhook: current.plannersWebhook, remindersEnabled: current.remindersEnabled },
    });
    const count = openJoining ? (await tx.person.updateMany({ where: { active: true, pending: true }, data: { pending: false } })).count : 0;
    await audit(tx, { actorId: viewer.id, entityType: "AppSettings", entityId: "1", action: "open-joining", before: { openJoining: current.openJoining }, after: { openJoining, letIn: count } });
    return count;
  });
  revalidatePath("/", "layout");
  if (!openJoining) return { ok: true, message: "New people wait for a planner again." };
  return { ok: true, message: letIn ? `Saved. ${letIn} ${letIn === 1 ? "person" : "people"} waiting ${letIn === 1 ? "was" : "were"} let in.` : "Saved." };
}
