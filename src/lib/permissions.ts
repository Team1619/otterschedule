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
  /** A member in a team-wide leadership role (captain, president, ...). See isTeamLead(). */
  isTeamLead: boolean;
  /** Runs the app, and may see and do everything. From the person's flag or ADMIN_EMAILS. */
  isAdmin: boolean;
  /** Signed up themselves and waiting for approval: can only finish onboarding. */
  pending: boolean;
  /** Went through the first-sign-in setup. */
  onboarded: boolean;
  memberships: { role: MembershipRole; isPrimary: boolean; subteam: { id: string; name: string } }[];
}

const LEAD_ROLES: MembershipRole[] = ["LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"];

type Who = { isAdmin?: boolean; pending?: boolean };
/** Admins may see and do everything a planner can, and see everything anyone can. */
const admin = (v: Who) => !!v.isAdmin && !v.pending;

/** Members and mentors sign up for shifts, once approved. Volunteers never do. */
export function canSignUp(v: Pick<Viewer, "kind"> & Who): boolean {
  return (v.kind === "MEMBER" || v.kind === "MENTOR") && !v.pending;
}

/** A private calendar link to one's own shifts: everyone who signs up. Members may share it with parents. */
export function canHaveCalendarLink(v: Pick<Viewer, "kind"> & Who): boolean {
  return canSignUp(v);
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
export function isPlanner(v: Pick<Viewer, "isPlanner" | "kind"> & Who): boolean {
  return (v.isPlanner && v.kind === "MENTOR" && !v.pending) || admin(v);
}

/**
 * Admins run the app itself (team settings, sign-in, notifications, who else is an admin) and
 * may see and do everything: every page, everyone's reasons, notes and emails, and every
 * planner screen. Any kind of person can be one, alongside their other roles.
 */
export function isAdmin(v: Pick<Viewer, "isAdmin"> & Who): boolean {
  return admin(v);
}

export function isSubteamLead(v: Pick<Viewer, "memberships">): boolean {
  return v.memberships.some((m) => LEAD_ROLES.includes(m.role));
}

/**
 * Who is signed up for each shift: every signed-in member and mentor.
 * Names and "running late" are for everyone; the private parts have their own checks below.
 */
export function canViewCoverage(v: Pick<Viewer, "kind"> & Who): boolean {
  return canSignUp(v) || admin(v);
}

/** The team calendar: everyone who signs up, and admins. */
export function canViewCalendar(v: Pick<Viewer, "kind"> & Who): boolean {
  return canSignUp(v) || admin(v);
}

/**
 * Team leads: members in a team-wide leadership role, whatever the team calls it (captain,
 * president, ...). They see what a subteam's member lead sees, for every subteam and member:
 * never reasons, notes, emails, diets or mentors' workloads, and they change nothing a plain
 * member could not. The flag means nothing on mentors, who already see every member.
 */
export function isTeamLead(v: Pick<Viewer, "kind" | "isTeamLead"> & Who): boolean {
  return v.isTeamLead && v.kind === "MEMBER" && !v.pending;
}

/** Member lead or assistant lead of any subteam (mentors hold LEAD_MENTOR), or a team lead. */
function isMemberLead(v: Pick<Viewer, "kind" | "memberships" | "isTeamLead"> & Who): boolean {
  return isTeamLead(v) || (v.kind === "MEMBER" && v.memberships.some((m) => m.role === "LEAD" || m.role === "ASSISTANT_LEAD"));
}

/**
 * The fewer-than-two-mentors flag and the Mentor gaps list: member leads,
 * assistant leads, mentors (including lead mentors) and planners. Members without a lead role
 * never see them.
 */
export function canSeeMentorFlag(v: Pick<Viewer, "kind" | "memberships" | "isTeamLead"> & Who): boolean {
  return v.kind === "MENTOR" || isMemberLead(v) || admin(v);
}

/** Other people's drop reasons and notes, and the note with "running late": mentors and planners. */
export function canSeeReasonsAndNotes(v: Pick<Viewer, "kind"> & Who): boolean {
  return v.kind === "MENTOR" || admin(v);
}

/**
 * The list of who dropped a shift: mentors, planners, and member leads and
 * assistant leads. Member leads see the names, never the reason or note.
 */
export function canSeeDroppedList(v: Pick<Viewer, "kind" | "memberships" | "isTeamLead"> & Who): boolean {
  return v.kind === "MENTOR" || isMemberLead(v) || admin(v);
}

/** Other people's emails: planners only. */
export function canSeeEmails(v: Pick<Viewer, "isPlanner" | "kind"> & Who): boolean {
  return isPlanner(v);
}

/**
 * A subteam's lists (My subteam, and its Days without the lead on Coverage):
 * the subteam's member lead and assistant lead, every mentor on the subteam (lead mentor
 * included), and planners and team leads for any subteam.
 */
export function canViewSubteam(v: Pick<Viewer, "isPlanner" | "kind" | "memberships" | "isTeamLead"> & Who, subteamId: string): boolean {
  return seesEverySubteam(v) || ownSubteamIds(v).includes(subteamId);
}

/** Planners, admins and team leads open any subteam on My subteam. */
export function seesEverySubteam(v: Pick<Viewer, "isPlanner" | "kind" | "isTeamLead"> & Who): boolean {
  return isPlanner(v) || isTeamLead(v);
}

/**
 * The tools on My subteam that change something or hand out a link (the subteam's calendar
 * link, the Star Chart import): its leads, its mentors and planners. Team leads only look.
 */
export function canManageSubteam(v: Pick<Viewer, "isPlanner" | "kind" | "memberships"> & Who, subteamId: string): boolean {
  return isPlanner(v) || ownSubteamIds(v).includes(subteamId);
}

/** The subteams someone leads, or mentors. */
export function ownSubteamIds(v: Pick<Viewer, "kind" | "memberships">): string[] {
  return v.memberships
    .filter((m) => v.kind === "MENTOR" || m.role === "LEAD" || m.role === "ASSISTANT_LEAD")
    .map((m) => m.subteam.id);
}

export function canViewSomeSubteam(v: Pick<Viewer, "isPlanner" | "kind" | "memberships" | "isTeamLead"> & Who): boolean {
  return seesEverySubteam(v) || ownSubteamIds(v).length > 0;
}

/** Someone whose season or workload is looked at. */
export interface SeasonSubject {
  id: string;
  kind: PersonKind;
  subteamIds: string[];
}

/**
 * Someone's shifts across the season and how heavy their weeks are (Workload and the person's
 * season page). Planners and admins: everyone. Mentors and team leads: every member. A
 * subteam's member lead and assistant lead: the members on it, primary or secondary. Everyone:
 * their own. Only planners and admins see another mentor's.
 */
export function canSeeSeasonOf(v: Pick<Viewer, "id" | "isPlanner" | "kind" | "memberships" | "isTeamLead"> & Who, person: SeasonSubject): boolean {
  if (v.pending || person.kind === "VOLUNTEER") return false;
  if (isPlanner(v) || (v.id === person.id && canSignUp(v))) return true;
  if (person.kind !== "MEMBER") return false;
  return seesEveryMember(v) || (v.kind === "MEMBER" && ownSubteamIds(v).some((id) => person.subteamIds.includes(id)));
}

/** Mentors, team leads, planners and admins see every member's season. */
export function seesEveryMember(v: Pick<Viewer, "isPlanner" | "kind" | "isTeamLead"> & Who): boolean {
  return isPlanner(v) || isTeamLead(v) || (v.kind === "MENTOR" && !v.pending);
}

/** Workload: anyone who may see someone else's season. */
export function canViewWorkload(v: Pick<Viewer, "isPlanner" | "kind" | "memberships" | "isTeamLead"> & Who): boolean {
  return seesEveryMember(v) || (v.kind === "MEMBER" && !v.pending && ownSubteamIds(v).length > 0);
}

/** Meal headcounts (counts only, no individual details). */
export function canViewMeals(v: Pick<Viewer, "isPlanner" | "isMealCoordinator" | "kind"> & Who): boolean {
  return isPlanner(v) || v.isMealCoordinator;
}

/**
 * Who is eating a meal, by name, with their food allergies, diets and notes (the meal's day
 * page). Meal coordinators, planners and admins: whoever plans the food.
 */
export function canSeeFoodNeeds(v: Pick<Viewer, "isPlanner" | "isMealCoordinator" | "kind"> & Who): boolean {
  return isPlanner(v) || (v.isMealCoordinator && !v.pending);
}

/** The team's allergy and diet lists (Meals -> Diets and allergies): whoever plans the food. */
export const canManageFoodOptions = canSeeFoodNeeds;

/**
 * Changing someone's diets and food allergies: members and mentors their own (in Settings),
 * planners and admins anyone's who eats at meals.
 */
export function canEditFood(v: Pick<Viewer, "id" | "isPlanner" | "kind"> & Who, person: { id: string; kind: PersonKind }): boolean {
  if (person.kind === "VOLUNTEER") return false;
  return (v.id === person.id && canSignUp(v)) || isPlanner(v);
}

export interface NavItem {
  href: string;
  label: string;
}

export function navItemsFor(v: Viewer): NavItem[] {
  const items: NavItem[] = [{ href: "/", label: "Home" }];
  if (canSignUp(v)) items.push({ href: "/my-shifts", label: "Sign up" });
  if (canViewCalendar(v)) items.push({ href: "/calendar", label: "Calendar" });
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
