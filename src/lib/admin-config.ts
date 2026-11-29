/**
 * ADMIN_EMAILS: a comma-separated list of people who are admins whatever the database says.
 * It is how the first admin gets in on a new install; after that, admins grant the role in the
 * app. Pure.
 */
type Env = Record<string, string | undefined>;

export function adminEmailsFromEnv(env: Env = process.env): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(/[,\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@")),
  );
}
