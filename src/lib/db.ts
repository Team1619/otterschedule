import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { databaseUrl } from "@/lib/database-url";

function createClient() {
  // `next build` loads modules to collect page data, with no database. The client does not
  // connect until its first query, so a placeholder is safe there; at runtime it is an error.
  const building = process.env.NEXT_PHASE === "phase-production-build";
  const connectionString = databaseUrl() ?? (building ? "postgresql://build@localhost:5432/build" : undefined);
  if (!connectionString) throw new Error("Set DATABASE_URL, or POSTGRES_PASSWORD (compose.yaml)");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

// Reuse one client across hot reloads in development.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
