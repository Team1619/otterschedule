import "server-only";
import { prisma } from "@/lib/db";

/** The one active season, or null if none is set up yet. */
export async function getActiveSeason() {
  return prisma.season.findFirst({ where: { isActive: true } });
}
