/**
 * The team's email domains (ROSTER_EMAIL_DOMAIN): one, or several separated by commas, such as
 * "team1619.org, up-a-creek.org". Roster emails must be on one of them, and only verified
 * addresses on them sign in. There is no default: an instance without any would accept nobody,
 * so it fails loudly instead. Pure.
 */
type Env = Record<string, string | undefined>;

export function rosterEmailDomains(env: Env = process.env): string[] {
  const domains = [
    ...new Set(
      (env.ROSTER_EMAIL_DOMAIN ?? "")
        .split(/[,\s]+/)
        .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean),
    ),
  ];
  if (!domains.length) throw new Error("ROSTER_EMAIL_DOMAIN is not set: set it to the team's email domain, e.g. example.org (several: separate them with commas).");
  const bad = domains.find((d) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d));
  if (bad) throw new Error(`ROSTER_EMAIL_DOMAIN: "${bad}" is not a domain such as example.org.`);
  return domains;
}

/** Whether an address is on one of the team's domains (exactly: a subdomain does not count). */
export function onTeamDomain(email: string, domains: string[]): boolean {
  const at = email.trim().toLowerCase().lastIndexOf("@");
  return at > 0 && domains.includes(email.trim().toLowerCase().slice(at + 1));
}

/** "team1619.org", "team1619.org or up-a-creek.org", "a.org, b.org or c.org". */
export function domainList(domains: string[], prefix = ""): string {
  const items = domains.map((d) => `${prefix}${d}`);
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
}

export const MAX_CSV_BYTES = 1_000_000;
