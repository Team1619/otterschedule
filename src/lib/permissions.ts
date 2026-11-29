/**
 * Who may do what. Pure functions on plain data so they can be unit-tested; every page and
 * server action must check these on the server.
 */
export type PersonKind = "MEMBER" | "MENTOR" | "VOLUNTEER";
export type MembershipRole = "NONE" | "LEAD" | "ASSISTANT_LEAD" | "LEAD_MENTOR";

export interface Viewer {
  id: string;
  displayName: string;
  kind: PersonKind;
  isPlanner: boolean;
  isMealCoordinator: boolean;
  /** Runs the app (Admin screens). From the person's flag or ADMIN_EMAILS. */
  isAdmin: boolean;
  memberships: { role: MembershipRole; isPrimary: boolean; subteam: { id: string; name: string } }[];
}

const LEAD_ROLES: MembershipRole[] = ["LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"];

/** Members and mentors sign up for shifts. Volunteers never do. */
export function canSignUp(v: Pick<Viewer, "kind">): boolean {
  return v.kind === "MEMBER" || v.kind === "MENTOR";
}

/** The private calendar link for parents: members only. */
export function canHaveParentLink(v: Pick<Viewer, "kind">): boolean {
  return v.kind === "MEMBER";
}

/** Only approved mentors count toward the two-mentor rule; volunteers never do. */
export function countsAsMentor(v: Pick<Viewer, "kind">): boolean {
  return v.kind === "MENTOR";
}

/**
 * Planner rights come only from the planner flag, never from a subteam lead role, and only
 * mentors can be planners: planners see everyone's drop reasons and emails.
 * The database also refuses the flag on anyone who is not a mentor.
 */
export function isPlanner(v: Pick<Viewer, "isPlanner" | "kind">): boolean {
  return v.isPlanner && v.kind === "MENTOR";
}

/**
 * Admins run the app itself: team settings, notifications, who else is an admin. Any kind of
 * person can be one. It grants no access to people's data: reasons, notes and emails follow
 * the planner and mentor rules as for anyone else.
 */
export function isAdmin(v: Pick<Viewer, "isAdmin">): boolean {
  return v.isAdmin;
}

export function isSubteamLead(v: Pick<Viewer, "memberships">): boolean {
  return v.memberships.some((m) => LEAD_ROLES.includes(m.role));
}

/**
 * Who is signed up for each shift: every signed-in member and mentor.
 * Names and "running late" are for everyone; the private parts have their own checks below.
 */
export function canViewCoverage(v: Pick<Viewer, "kind">): boolean {
  return canSignUp(v);
}

/** Member lead or assistant lead of any subteam (a member's lead roles; mentors hold LEAD_MENTOR). */
function isMemberLead(v: Pick<Viewer, "kind" | "memberships">): boolean {
  return v.kind === "MEMBER" && v.memberships.some((m) => m.role === "LEAD" || m.role === "ASSISTANT_LEAD");
}

/**
 * The fewer-than-two-mentors flag and the Mentor gaps list: member leads,
 * assistant leads, mentors (including lead mentors) and planners. Members without a lead role
 * never see them.
 */
export function canSeeMentorFlag(v: Pick<Viewer, "kind" | "memberships">): boolean {
  return v.kind === "MENTOR" || isMemberLead(v);
}

/** Other people's drop reasons and notes, and the note with "running late": mentors and planners. */
export function canSeeReasonsAndNotes(v: Pick<Viewer, "kind">): boolean {
  return v.kind === "MENTOR";
}

/**
 * The list of who dropped a shift: mentors, planners, and member leads and
 * assistant leads. Member leads see the names, never the reason or note.
 */
export function canSeeDroppedList(v: Pick<Viewer, "kind" | "memberships">): boolean {
  return v.kind === "MENTOR" || isMemberLead(v);
}

/** Other people's emails: planners only. */
export function canSeeEmails(v: Pick<Viewer, "isPlanner" | "kind">): boolean {
  return isPlanner(v);
}

/**
 * A subteam's lists (My subteam, and its Days without the lead on Coverage):
 * the subteam's member lead and assistant lead, every mentor on the subteam (lead mentor
 * included), and planners for any subteam.
 */
export function canViewSubteam(v: Pick<Viewer, "isPlanner" | "kind" | "memberships">, subteamId: string): boolean {
  return isPlanner(v) || viewableSubteamIds(v).includes(subteamId);
}

/** The subteams a non-planner may open on My subteam. */
export function viewableSubteamIds(v: Pick<Viewer, "kind" | "memberships">): string[] {
  return v.memberships
    .filter((m) => v.kind === "MENTOR" || m.role === "LEAD" || m.role === "ASSISTANT_LEAD")
    .map((m) => m.subteam.id);
}

export function canViewSomeSubteam(v: Pick<Viewer, "isPlanner" | "kind" | "memberships">): boolean {
  return isPlanner(v) || viewableSubteamIds(v).length > 0;
}

/** Meal headcounts (counts only, no individual details). */
export function canViewMeals(v: Pick<Viewer, "isPlanner" | "isMealCoordinator" | "kind">): boolean {
  return isPlanner(v) || v.isMealCoordinator;
}

export interface NavItem {
  href: string;
  label: string;
}

export function navItemsFor(v: Viewer): NavItem[] {
  const items: NavItem[] = [{ href: "/", label: "Home" }];
  if (canSignUp(v)) items.push({ href: "/my-shifts", label: "Sign up" });
  if (canSignUp(v)) items.push({ href: "/calendar", label: "Calendar" });
  if (canViewCoverage(v)) items.push({ href: "/coverage", label: "Coverage" });
  if (canViewSomeSubteam(v)) items.push({ href: "/subteam", label: "My subteam" });
  if (canViewMeals(v)) items.push({ href: "/meals", label: "Meals" });
  if (isPlanner(v)) items.push({ href: "/planner", label: "Planner" });
  if (isAdmin(v)) items.push({ href: "/admin", label: "Admin" });
  return items;
}

export function kindLabel(kind: PersonKind): string {
  return { MEMBER: "Member", MENTOR: "Mentor", VOLUNTEER: "Volunteer" }[kind];
}

export function roleLabel(role: MembershipRole): string | null {
  return { NONE: null, LEAD: "Lead", ASSISTANT_LEAD: "Assistant lead", LEAD_MENTOR: "Lead mentor" }[
    role
  ];
}
