/**
 * Roster emails must be on this domain: the team's Google Workspace domain (ROSTER_EMAIL_DOMAIN).
 * There is no default: an instance without it would accept nobody, so it fails loudly instead.
 */
export function rosterEmailDomain(env: Record<string, string | undefined> = process.env): string {
  const domain = env.ROSTER_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!domain) throw new Error("ROSTER_EMAIL_DOMAIN is not set: set it to the team's email domain, e.g. example.org.");
  return domain;
}

export const MAX_CSV_BYTES = 1_000_000;
