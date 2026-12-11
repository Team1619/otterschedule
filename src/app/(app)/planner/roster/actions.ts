"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { loadFoodOptions } from "@/lib/food-options";
import { applyRoster, previewRoster, RosterRefusal } from "@/lib/roster/apply";
import { MAX_CSV_BYTES, rosterEmailDomains } from "@/lib/roster/config";
import { isLargeDeactivation, readRoster } from "@/lib/roster/csv";
import { getActiveSeason } from "@/lib/season";
import { rosterShortAlert } from "@/lib/slack/messages";
import { plannersWebhook } from "@/lib/app-settings";
import { appUrl, sendSlack } from "@/lib/slack/send";
import { rosterShortPush } from "@/lib/push/messages";
import { sendPush } from "@/lib/push/send";
import { requirePlanner } from "@/lib/session";

export interface RosterState {
  csv: string;
  errors?: { line: number; message: string }[];
  message?: string;
  preview?: {
    add: { name: string; email: string; detail: string }[];
    update: { name: string; changes: string[] }[];
    reactivate: string[];
    deactivate: { name: string; email: string }[];
    unchanged: number;
    /** True when the file deactivates so many people that applying needs an extra confirmation. */
    large: boolean;
  };
  applied?: string;
}

async function csvFrom(form: FormData): Promise<string | { error: string }> {
  const file = form.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CSV_BYTES) return { error: "The file is too large (over 1 MB)." };
    return file.text();
  }
  const text = String(form.get("csv") ?? "");
  if (text.length > MAX_CSV_BYTES) return { error: "The text is too large (over 1 MB)." };
  return text;
}

async function parse(form: FormData) {
  const season = await getActiveSeason();
  if (!season) return { error: "No active season." } as const;
  const csv = await csvFrom(form);
  if (typeof csv !== "string") return { error: csv.error } as const;
  const subteams = await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, select: { name: true } });
  const { rows, errors } = readRoster(csv, { subteamNames: subteams.map((s) => s.name), emailDomains: rosterEmailDomains(), foodOptions: await loadFoodOptions(prisma) });
  return { season, csv, rows, errors } as const;
}

/** Step 1: read the file and show what would change. Writes nothing. */
export async function previewRosterAction(_prev: RosterState | null, form: FormData): Promise<RosterState> {
  await requirePlanner();
  const p = await parse(form);
  if ("error" in p) return { csv: "", message: p.error };
  if (p.errors.length) return { csv: p.csv, errors: p.errors };
  const d = await previewRoster(prisma, p.season.id, p.rows);
  const detail = (r: (typeof p.rows)[number]) =>
    [r.kind.toLowerCase(), r.primarySubteam, r.leadRole !== "NONE" ? r.leadRole.toLowerCase().replace("_", " ") : null, r.planner ? "planner" : null]
      .filter(Boolean)
      .join(" · ");
  return {
    csv: p.csv,
    preview: {
      add: d.add.map((r) => ({ name: r.name, email: r.email, detail: detail(r) })),
      update: d.update.map((u) => ({ name: u.row.name, changes: u.changes })),
      reactivate: d.reactivate.map((r) => r.row.name),
      deactivate: d.deactivate.map((p) => ({ name: p.displayName, email: p.email })),
      unchanged: d.unchanged,
      large: isLargeDeactivation(d.deactivate.length, d.deactivate.length + d.unchanged + d.update.filter((u) => u.person.active).length),
    },
  };
}

/** Step 2: apply. Re-reads and re-checks the file: the preview is never trusted. */
export async function applyRosterAction(_prev: RosterState | null, form: FormData): Promise<RosterState> {
  const viewer = await requirePlanner();
  const p = await parse(form);
  if ("error" in p) return { csv: "", message: p.error };
  if (p.errors.length) return { csv: p.csv, errors: p.errors };
  try {
    const s = await applyRoster(prisma, {
      seasonId: p.season.id,
      rows: p.rows,
      actor: { id: viewer.id, isAdmin: viewer.isAdmin },
      allowLargeDeactivation: form.get("confirmLarge") === "yes",
    });
    if (s.shiftsLeftShort > 0) {
      await Promise.all([
        sendSlack([{ webhook: await plannersWebhook(), text: rosterShortAlert({ count: s.shiftsLeftShort, min: p.season.minMentorsPerShift, appUrl: appUrl() }) }]),
        sendPush("MENTOR_SHORT", { planners: true }, rosterShortPush({ count: s.shiftsLeftShort, min: p.season.minMentorsPerShift })),
      ]);
    }
    revalidatePath("/", "layout");
    return {
      csv: "",
      applied: `Roster updated: ${s.added} added, ${s.updated} changed, ${s.reactivated} back, ${s.deactivated} deactivated (${s.signupsDropped} of their upcoming signups dropped).`,
    };
  } catch (e) {
    if (e instanceof RosterRefusal) return { csv: p.csv, message: e.message };
    throw e;
  }
}
