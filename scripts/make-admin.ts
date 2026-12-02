/**
 * Makes someone an admin from the server's command line: for a new install, or when every
 * admin account is lost (people left, or an admin removed the last one).
 *
 *   docker compose exec app npx tsx scripts/make-admin.ts someone@example.org
 *   docker compose exec app npx tsx scripts/make-admin.ts someone@example.org --name "Pat Example"
 *
 * The address must be on one of the ROSTER_EMAIL_DOMAIN domains. Someone already in the app becomes an admin (and
 * is let in, if they were waiting for approval or deactivated); anyone else is added as a
 * volunteer admin, who can then sign in and fix the rest. Run it with --remove to take admin
 * away. Recorded in the audit log with no signed-in person.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { databaseUrl } from "../src/lib/database-url";
import { domainList, onTeamDomain, rosterEmailDomains } from "../src/lib/roster/config";

async function main() {
  const args = process.argv.slice(2);
  const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();
  const nameAt = args.indexOf("--name");
  const name = nameAt >= 0 ? args[nameAt + 1]?.replace(/\s+/g, " ").trim() : undefined;
  const remove = args.includes("--remove");
  if (!email || !email.includes("@")) throw new Error('Usage: tsx scripts/make-admin.ts <email> [--name "Full Name"] [--remove]');
  const domains = rosterEmailDomains();
  if (!onTeamDomain(email, domains)) throw new Error(`${email} is not a ${domainList(domains, "@")} address, so it could never sign in.`);

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl() }) });
  try {
    const existing = await db.person.findUnique({ where: { email } });
    if (remove) {
      if (!existing?.isAdmin) return console.log(`${email} is not an admin.`);
      await db.person.update({ where: { id: existing.id }, data: { isAdmin: false } });
      await db.auditLog.create({ data: { actorId: null, entityType: "Person", entityId: existing.id, action: "admin-revoke-cli" } });
      return console.log(`${existing.displayName} is no longer an admin. (ADMIN_EMAILS on the server still wins.)`);
    }
    if (existing) {
      await db.person.update({ where: { id: existing.id }, data: { isAdmin: true, active: true, pending: false } });
      await db.auditLog.create({ data: { actorId: null, entityType: "Person", entityId: existing.id, action: "admin-grant-cli" } });
      console.log(`${existing.displayName} is now an admin${existing.active ? "" : " (reactivated)"}${existing.pending ? " and is let in" : ""}.`);
    } else {
      const display = name || email.split("@")[0];
      const person = await db.person.create({
        data: { email, displayName: display, rosterName: display, kind: "VOLUNTEER", isAdmin: true, pending: false },
      });
      await db.auditLog.create({ data: { actorId: null, entityType: "Person", entityId: person.id, action: "admin-create-cli" } });
      console.log(`Added ${display} <${email}> as a volunteer admin. They can sign in now.`);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
