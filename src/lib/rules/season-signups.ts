/**
 * Season signup progress, team-wide, for planners: how many members and mentors have signed
 * up for at least one shift this season, and who has not. Pure.
 */
import { counts, type RuleSignup } from "./types";

export interface SeasonPerson {
  personId: string;
  kind: "MEMBER" | "MENTOR" | "VOLUNTEER";
  /** False once deactivated, or while waiting for approval: not on the team (yet). */
  active: boolean;
}

export interface SignupTally {
  signedUp: number;
  total: number;
}

export interface SeasonSignupProgress {
  members: SignupTally;
  mentors: SignupTally;
  all: SignupTally;
  /** Ids of active members and mentors with no planned or attended signup, in input order. */
  notSignedUp: string[];
}

/**
 * Signed up = at least one planned or attended signup this season, the same test as My
 * subteam's "Not signed up yet". Volunteers never sign up, so they are left out.
 */
export function seasonSignupProgress(
  people: SeasonPerson[],
  signups: Pick<RuleSignup, "personId" | "status" | "personActive">[],
): SeasonSignupProgress {
  const has = new Set(signups.filter(counts).map((s) => s.personId));
  const team = people.filter((p) => p.active && (p.kind === "MEMBER" || p.kind === "MENTOR"));
  const tally = (kind: "MEMBER" | "MENTOR"): SignupTally => {
    const of = team.filter((p) => p.kind === kind);
    return { signedUp: of.filter((p) => has.has(p.personId)).length, total: of.length };
  };
  const members = tally("MEMBER");
  const mentors = tally("MENTOR");
  return {
    members,
    mentors,
    all: { signedUp: members.signedUp + mentors.signedUp, total: members.total + mentors.total },
    notSignedUp: team.filter((p) => !has.has(p.personId)).map((p) => p.personId),
  };
}
