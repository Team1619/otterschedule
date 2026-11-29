/**
 * Slack alert texts. Pure. Slack channels
 * include members, so a message names who dropped and which shift, never a reason or note.
 */
import { formatLongDate, formatTime } from "@/lib/dates";

export interface AlertShift {
  name: string;
  localDate: Date;
  startLocal: string;
}

const when = (s: AlertShift) => `${formatLongDate(s.localDate)}, ${formatTime(s.startLocal)}`;
const escape = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** To planners: a shift now has fewer than the minimum mentors. */
export function twoMentorAlert(a: { shift: AlertShift; mentors: number; min: number; droppedBy: string; appUrl: string; shiftId: string }) {
  return (
    `:rotating_light: *${escape(a.shift.name)}, ${when(a.shift)}* now has ${a.mentors} mentor${a.mentors === 1 ? "" : "s"} ` +
    `(needs ${a.min}) after ${escape(a.droppedBy)} dropped. <${a.appUrl}/coverage/shift/${a.shiftId}|See the shift>`
  );
}

/**
 * To the subteam's channel, which is how its leads hear of it: someone dropped after the
 * signup deadline. `hoursBefore` is set when the drop is within the late-drop
 * window, and the message is then marked as a late drop.
 */
export function dropAlert(a: {
  shift: AlertShift;
  personName: string;
  subteamName: string;
  hoursBefore: number | null;
  leadNames: string[];
  appUrl: string;
  shiftId: string;
}) {
  const leads = a.leadNames.length ? ` Leads: ${a.leadNames.map(escape).join(", ")}.` : "";
  const dropped = `${escape(a.personName)} (${escape(a.subteamName)}) dropped *${escape(a.shift.name)}, ${when(a.shift)}*`;
  const link = ` <${a.appUrl}/coverage/shift/${a.shiftId}|See the shift>`;
  if (a.hoursBefore === null) return `:information_source: ${dropped}.${leads}${link}`;
  const whole = Math.floor(a.hoursBefore);
  const hours = whole < 1 ? "less than an hour" : `${whole} ${whole === 1 ? "hour" : "hours"}`;
  return `:warning: *Late drop:* ${dropped}, ${hours} before it starts.${leads}${link}`;
}

/** To planners: someone with a team email signed in for the first time and waits for approval. Name only. */
export function newPersonAlert(a: { name: string; appUrl: string }) {
  return `:wave: ${a.name} signed in for the first time and is waiting for approval. <${a.appUrl}/planner/requests|Requests>`;
}

/** To planners, after a roster import: shifts left short by people removed from the roster. */
export function rosterShortAlert(a: { count: number; min: number; appUrl: string }) {
  return `:rotating_light: The roster import left ${a.count} upcoming shift${a.count === 1 ? "" : "s"} with fewer than ${a.min} mentors. <${a.appUrl}/coverage#mentor-gaps|Mentor gaps>`;
}
