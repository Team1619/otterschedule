import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { teamFromEnv, type Team } from "@/lib/team-config";

/** The team's saved settings, or the environment's defaults until a planner saves them. */
export const getTeam = cache(async (): Promise<Team> => {
  const row = await prisma.teamSettings.findUnique({ where: { id: 1 } });
  return row ? { teamNumber: row.teamNumber, teamName: row.teamName, brandColor: row.brandColor } : teamFromEnv();
});
