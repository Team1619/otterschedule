/**
 * Deleting a person for good, for an account that should never have been there (a service
 * account that signed in by mistake, a duplicate). Only someone nothing else points at can
 * go: anyone with shift history is deactivated instead, which keeps the history. Pure.
 */
export interface DeleteFacts {
  /** The admin is looking at their own page. */
  self: boolean;
  /** ADMIN_EMAILS names them: they would be back as an admin on their next sign-in. */
  adminViaServer: boolean;
  /** Their own signups, in any state (planned, dropped, past). */
  signups: number;
  /** Signups they made for someone else. */
  signupsForOthers: number;
}

/** Why this person can't be deleted; empty when they can. */
export function deleteBlockers(f: DeleteFacts): string[] {
  const out: string[] = [];
  if (f.self) out.push("You can't delete yourself.");
  if (f.adminViaServer) out.push("ADMIN_EMAILS on the server makes them an admin: take them out of it first.");
  if (f.signups > 0) out.push(`They have ${f.signups} ${f.signups === 1 ? "signup" : "signups"} in the schedule's history.`);
  if (f.signupsForOthers > 0) out.push(`They signed ${f.signupsForOthers === 1 ? "someone" : "people"} up for ${f.signupsForOthers} ${f.signupsForOthers === 1 ? "shift" : "shifts"}.`);
  return out;
}
