/**
 * Push notification texts. Pure. Like the Slack alerts they name people and shifts, never a
 * drop's reason or note: a notification can show on a lock screen.
 */
import { formatLongDate, formatTime } from "@/lib/dates";
import { KIND_WORD, LEAD_WORD, type Kind, type LeadRole } from "@/lib/people/profile";

export interface PushMessage {
  title: string;
  body: string;
  /** Where a tap goes: a path in the app. */
  url: string;
  /** Notifications with the same tag replace each other on the device. */
  tag: string;
}

interface AlertShift {
  name: string;
  localDate: Date;
  startLocal: string;
}

const when = (s: AlertShift) => `${formatLongDate(s.localDate)}, ${formatTime(s.startLocal)}`;
const article = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

export function joinRequestPush(a: { name: string }): PushMessage {
  return { title: "Someone is waiting to join", body: `${a.name} signed in for the first time and is waiting for approval.`, url: "/planner/requests", tag: "requests" };
}

/** Null when nothing is asked. */
export function roleRequestPush(a: { name: string; kind: Kind | null; leadRole: LeadRole | null }): PushMessage | null {
  const asks = [
    a.kind && `to be ${article(KIND_WORD[a.kind])} ${KIND_WORD[a.kind].toLowerCase()}`,
    a.leadRole && a.leadRole !== "NONE" && `for the ${LEAD_WORD[a.leadRole].toLowerCase()} role`,
  ].filter(Boolean);
  if (!asks.length) return null;
  return { title: "Role request", body: `${a.name} asked ${asks.join(" and ")}.`, url: "/planner/requests", tag: "requests" };
}

export function mentorShortPush(a: { shift: AlertShift; mentors: number; min: number; droppedBy: string; shiftId: string }): PushMessage {
  return {
    title: "Shift short of mentors",
    body: `${a.shift.name}, ${when(a.shift)} now has ${a.mentors} mentor${a.mentors === 1 ? "" : "s"} (needs ${a.min}) after ${a.droppedBy} dropped.`,
    url: `/coverage/shift/${a.shiftId}`,
    tag: `short-${a.shiftId}`,
  };
}

export function rosterShortPush(a: { count: number; min: number }): PushMessage {
  return {
    title: "Shifts short of mentors",
    body: `The roster import left ${a.count} upcoming shift${a.count === 1 ? "" : "s"} with fewer than ${a.min} mentors.`,
    url: "/coverage#mentor-gaps",
    tag: "roster-short",
  };
}

/** `hoursBefore` is set when the drop is within the late-drop window. */
export function subteamDropPush(a: { shift: AlertShift; personName: string; subteamName: string; hoursBefore: number | null; shiftId: string }): PushMessage {
  const late = a.hoursBefore !== null;
  const whole = Math.floor(a.hoursBefore ?? 0);
  const hours = whole < 1 ? "less than an hour" : `${whole} ${whole === 1 ? "hour" : "hours"}`;
  return {
    title: late ? `Late drop: ${a.subteamName}` : `Drop: ${a.subteamName}`,
    body: `${a.personName} dropped ${a.shift.name}, ${when(a.shift)}${late ? `, ${hours} before it starts` : ""}.`,
    url: `/coverage/shift/${a.shiftId}`,
    tag: `drop-${a.shiftId}`,
  };
}

/** To a subteam's leads: one notification for a batch of drops (Stop repeating). Never the reason. */
export function subteamBulkDropPush(a: { shifts: AlertShift[]; personName: string; subteamName: string; late: boolean; personId: string }): PushMessage {
  const n = a.shifts.length;
  const first = a.shifts[0];
  return {
    title: a.late ? `Late drops: ${a.subteamName}` : `Drops: ${a.subteamName}`,
    body: `${a.personName} dropped ${n} shift${n === 1 ? "" : "s"}${first ? `, starting ${first.name}, ${when(first)}` : ""}.`,
    url: "/coverage",
    tag: `drops-${a.personId}`,
  };
}
