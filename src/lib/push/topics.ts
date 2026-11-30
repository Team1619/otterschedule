/**
 * Push notification topics: who can get each, and how Settings names them. Pure.
 * Planners (and admins) hear about people waiting to join, role requests and shifts short of
 * mentors; leads hear about drops on their subteams. Same events as the Slack alerts.
 */
import type { PushTopic } from "@/generated/prisma/enums";
import { isPlanner, isSubteamLead, type Viewer } from "@/lib/permissions";

export const PUSH_TOPICS: { topic: PushTopic; label: string; detail: string; for: "planners" | "leads" }[] = [
  { topic: "JOIN_REQUEST", label: "Someone waiting to join", detail: "A new person signed in and needs a planner to let them in.", for: "planners" },
  { topic: "ROLE_REQUEST", label: "Role requests", detail: "Someone asked to be a mentor, or for a lead role.", for: "planners" },
  { topic: "MENTOR_SHORT", label: "Shifts short of mentors", detail: "After the signup deadline, a drop or a roster import leaves a shift below the mentor minimum.", for: "planners" },
  { topic: "SUBTEAM_DROP", label: "Drops on my subteams", detail: "After the signup deadline, someone on a subteam you lead drops a shift.", for: "leads" },
];

type Who = Pick<Viewer, "isPlanner" | "isAdmin" | "kind" | "pending" | "memberships">;

/** The topics this person can get, in Settings order. */
export function topicsFor(v: Who): typeof PUSH_TOPICS {
  const planner = isPlanner(v);
  const lead = !v.pending && isSubteamLead(v);
  return PUSH_TOPICS.filter((t) => (t.for === "planners" ? planner : lead));
}
