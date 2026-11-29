/** Roster emails must be on this domain: team1619.org in production; fake data uses team1619.test. */
export function rosterEmailDomain(env: Record<string, string | undefined> = process.env): string {
  return (env.ROSTER_EMAIL_DOMAIN ?? "team1619.org").trim().toLowerCase();
}

export const MAX_CSV_BYTES = 1_000_000;
