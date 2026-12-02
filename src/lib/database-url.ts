/**
 * The database connection URL. Plain module with no imports: prisma.config.ts and the
 * command-line scripts load it as well as the app.
 *
 * compose.yaml passes the database password on its own (POSTGRES_PASSWORD, with
 * POSTGRES_HOST), and this builds the URL with every part percent-encoded, so a password
 * from `openssl rand -base64 32` with `/`, `+` or `=` works. DATABASE_URL, when set, wins
 * (development, and anyone running their own database).
 */
type Env = Record<string, string | undefined>;

export function databaseUrl(env: Env = process.env): string | undefined {
  const url = env.DATABASE_URL?.trim();
  if (url) {
    checkDatabaseUrl(url);
    return url;
  }
  const password = env.POSTGRES_PASSWORD;
  if (!password) return undefined;
  const enc = encodeURIComponent;
  const user = env.POSTGRES_USER || "otterschedule";
  const host = env.POSTGRES_HOST || "db";
  const port = env.POSTGRES_PORT || "5432";
  const db = env.POSTGRES_DB || "otterschedule";
  return `postgresql://${enc(user)}:${enc(password)}@${host}:${port}/${enc(db)}`;
}

/**
 * Fails with a clear message when a password was put into DATABASE_URL without encoding.
 * A `/`, `?` or `#` in it ends the host part early, so the `@` that starts the host ends up
 * after the host, and Postgres is asked for a host such as `otterschedule:62`.
 */
export function checkDatabaseUrl(url: string): void {
  const authority = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const end = authority.search(/[/?#]/);
  const host = end < 0 ? authority : authority.slice(0, end);
  const rest = end < 0 ? "" : authority.slice(end);
  if (!host.includes("@") && rest.includes("@")) {
    throw new Error(
      "DATABASE_URL has a password with a character that must be percent-encoded (/ ? # @). " +
        "Set POSTGRES_PASSWORD and leave DATABASE_URL unset (compose.yaml does this), or encode the password, " +
        "or use one made with `openssl rand -hex 32`.",
    );
  }
}
