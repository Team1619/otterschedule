"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { cleanPreferredName, cleanPronouns, MAX_PHOTO_BYTES, planRoleRequest, planSubteams, validatePhoto } from "@/lib/people/profile";
import { notifyRoleRequest, recordRoleRequest } from "@/lib/people/requests";
import { applyOwnSubteams } from "@/lib/people/subteams";
import { getActiveSeason } from "@/lib/season";
import { requireViewer } from "@/lib/session";

/**
 * First sign-in: name, pronouns, picture, kind, subteams and lead role. The kind and lead role
 * are requests for a planner; for someone waiting for approval, so is everything else.
 */
export async function finishOnboarding(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const season = await getActiveSeason();
  const name = cleanPreferredName(form.get("preferredName"));
  const pronouns = cleanPronouns(form.get("pronouns"));
  const role = planRoleRequest({ kind: String(form.get("kind") ?? ""), leadRole: String(form.get("leadRole") ?? "NONE") });
  const errors = [name, pronouns, role].flatMap((r) => (r.ok ? [] : [r.message]));

  const me = await prisma.person.findUniqueOrThrow({
    where: { id: viewer.id },
    select: { kind: true, pending: true, rosterName: true, memberships: { where: { subteam: { seasonId: season?.id ?? "" } } } },
  });
  // Volunteers are on no subteam; everyone else picks one primary.
  const volunteer = role.ok && role.kind === "VOLUNTEER";
  const seasonSubteams = season ? (await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, select: { id: true } })).map((s) => s.id) : [];
  const subteams =
    volunteer || !season
      ? null
      : planSubteams({
          current: me.pending ? [] : me.memberships,
          seasonSubteamIds: seasonSubteams,
          primary: String(form.get("primary") ?? ""),
          secondary: form.getAll("secondary").map(String),
        });
  if (subteams && !subteams.ok) errors.push(subteams.message);

  const file = form.get("photo");
  let photo: { bytes: Uint8Array<ArrayBuffer>; contentType: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PHOTO_BYTES) errors.push("The picture is larger than 1 MB. Use a smaller one.");
    else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const r = validatePhoto(bytes);
      if (r.ok) photo = { bytes, contentType: r.contentType };
      else errors.push(r.message);
    }
  }
  if (errors.length || !name.ok || !pronouns.ok || !role.ok) return { ok: false, errors };

  await prisma.$transaction(async (tx) => {
    await tx.person.update({
      where: { id: viewer.id },
      data: { displayName: name.name ?? me.rosterName, nameChosen: name.name !== null, pronouns: pronouns.pronouns, onboarded: true },
    });
    if (photo) {
      const hash = createHash("sha256").update(photo.bytes).digest("hex").slice(0, 16);
      const data = { contentType: photo.contentType, data: photo.bytes, hash, source: "UPLOAD" as const };
      await tx.personPhoto.upsert({ where: { personId: viewer.id }, update: data, create: { personId: viewer.id, ...data } });
    }
    if (season && subteams?.ok) {
      await applyOwnSubteams(tx, { personId: viewer.id, seasonId: season.id, primary: subteams.primary, secondary: subteams.secondary });
    } else if (season && volunteer && me.pending) {
      await tx.subteamMembership.deleteMany({ where: { personId: viewer.id, subteam: { seasonId: season.id } } });
    }
    await recordRoleRequest(tx, { personId: viewer.id, seasonId: season?.id ?? null, pending: me.pending, currentKind: me.kind, kind: role.kind, leadRole: role.leadRole });
    await audit(tx, {
      actorId: viewer.id,
      entityType: "Person",
      entityId: viewer.id,
      action: "onboarding",
      after: { kind: role.kind, leadRole: role.leadRole, subteams: subteams?.ok ? [subteams.primary, ...subteams.secondary] : [], pending: me.pending },
    });
  });
  if (!me.pending) await notifyRoleRequest(viewer.id);
  redirect(me.pending ? "/welcome" : "/");
}
