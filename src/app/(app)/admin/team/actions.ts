"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { MAX_ASSET_BYTES, validateAsset } from "@/lib/brand/validate";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getTeam } from "@/lib/team";
import { validateTeam } from "@/lib/team-config";

/** Saves the team's name, number and brand color (one row, id 1). Admins only. */
export async function updateTeam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const r = validateTeam({ teamNumber: form.get("teamNumber"), teamName: form.get("teamName"), brandColor: form.get("brandColor") });
  if (!r.ok) return { ok: false, errors: r.errors };

  const before = await getTeam();
  await prisma.$transaction(async (tx) => {
    const after = await tx.teamSettings.upsert({ where: { id: 1 }, update: r.data, create: { id: 1, ...r.data } });
    await audit(tx, { actorId: viewer.id, entityType: "TeamSettings", entityId: "1", action: "update", before, after });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Team settings saved." };
}

const KINDS = ["LOGO", "LOGO_DARK", "ICON"] as const;
type Kind = (typeof KINDS)[number];
const parseKind = (v: FormDataEntryValue | null): Kind | null => (KINDS.includes(v as Kind) ? (v as Kind) : null);
const KIND_LABEL: Record<Kind, string> = { LOGO: "Logo", LOGO_DARK: "Dark-mode logo", ICON: "Icon" };

/** Uploads or replaces one of the team's images. Admins only; checked by its bytes. */
export async function uploadTeamAsset(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const kind = parseKind(form.get("kind"));
  const file = form.get("file");
  if (!kind) return { ok: false, message: "Unknown image." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose an image file." };
  if (file.size > MAX_ASSET_BYTES) return { ok: false, message: "The image is larger than 1 MB. Export it smaller and try again." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const r = validateAsset(bytes);
  if (!r.ok) return { ok: false, message: r.message };
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  await prisma.$transaction(async (tx) => {
    await tx.teamAsset.upsert({
      where: { kind },
      update: { contentType: r.contentType, data: bytes, hash },
      create: { kind, contentType: r.contentType, data: bytes, hash },
    });
    await audit(tx, { actorId: viewer.id, entityType: "TeamAsset", entityId: kind, action: "upload", after: { contentType: r.contentType, bytes: bytes.length, hash } });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `${KIND_LABEL[kind]} saved.` };
}

export async function removeTeamAsset(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const kind = parseKind(form.get("kind"));
  if (!kind) return { ok: false, message: "Unknown image." };
  await prisma.$transaction(async (tx) => {
    await tx.teamAsset.deleteMany({ where: { kind } });
    await audit(tx, { actorId: viewer.id, entityType: "TeamAsset", entityId: kind, action: "remove" });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `${KIND_LABEL[kind]} removed.` };
}
