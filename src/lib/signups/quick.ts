import "server-only";
import { iso, mondayOf } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { formatTime, weekdayOf } from "@/lib/dates";
import { refuseShift } from "./policy";
import { defaultSubteam, usualSubteams } from "./default-subteam";

export interface QuickShift {
  id: string;
  templateId: string | null;
  localDate: Date;
  startLocal: string;
  startsAt: Date;
  status: "OPEN" | "CANCELLED";
  seasonId: string;
}

/** What ShiftSignUp needs for one shift; null when this person can't sign up for it here. */
export interface ShiftSignUpProps {
  shiftId: string;
  signedUp: boolean;
  /** Schedule at that shift's week, scrolled to it: where Change or drop lives. */
  changeHref: string;
  subteams: { id: string; name: string }[];
  defaultSubteamId: string;
  /** For the snackbar: "Tue, Mar 3, 6:00 pm". */
  when: string;
}

/**
 * One-tap sign-up from Coverage, a shift's page and Home: the viewer's subteams this season,
 * which of the shifts they are already on, and the subteam each would go under (the one they
 * use for that weekly shift, else their primary, as on Schedule). Null for someone with no
 * subteam. Call only for people who may sign up (canSignUp).
 */
export async function quickSignUps(personId: string, seasonId: string, shifts: QuickShift[], now: Date = new Date()) {
  const memberships = await prisma.subteamMembership.findMany({
    where: { personId, subteam: { seasonId } },
    orderBy: [{ isPrimary: "desc" }, { subteam: { name: "asc" } }],
    select: { subteam: { select: { id: true, name: true } } },
  });
  if (memberships.length === 0) return null;
  const subteams = memberships.map((m) => m.subteam);
  const primary = subteams[0].id;
  const mine = new Set(
    (
      await prisma.signup.findMany({
        where: { personId, status: { in: ["PLANNED", "ATTENDED"] }, shiftId: { in: shifts.map((s) => s.id) } },
        select: { shiftId: true },
      })
    ).map((s) => s.shiftId),
  );
  const usual =
    subteams.length > 1
      ? usualSubteams(
          (
            await prisma.signup.findMany({
              where: { personId, status: { in: ["PLANNED", "ATTENDED"] }, shift: { seasonId } },
              select: { subteamId: true, shift: { select: { templateId: true, localDate: true } } },
              orderBy: { shift: { startsAt: "asc" } },
            })
          ).map((x) => ({ templateId: x.shift.templateId, weekday: weekdayOf(x.shift.localDate), subteamId: x.subteamId })),
          subteams.map((s) => s.id),
        )
      : new Map<string, string>();

  return (s: QuickShift): ShiftSignUpProps | null => {
    // Cancelled and started shifts offer nothing, as on Schedule.
    if (refuseShift(s, now)) return null;
    return {
      shiftId: s.id,
      signedUp: mine.has(s.id),
      changeHref: `/schedule?week=${iso(mondayOf(s.localDate))}&shift=${s.id}#shift-${s.id}`,
      subteams,
      defaultSubteamId: defaultSubteam({ templateId: s.templateId, weekday: weekdayOf(s.localDate) }, usual, primary),
      when: `${s.localDate.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" })}, ${formatTime(s.startLocal)}`,
    };
  };
}
