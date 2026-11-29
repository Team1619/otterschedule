/**
 * Team identity: who runs this OtterSchedule instance. Pure, so the defaults and the label
 * rules are unit-testable. The saved row (Planner -> Team) wins; until it exists, the
 * environment supplies the values: TEAM_NUMBER, TEAM_NAME, TEAM_COLOR.
 */
import { z } from "zod";

export interface Team {
  teamNumber: number | null;
  teamName: string;
  brandColor: string;
}

/** Material 3's baseline seed color, used when a team has not picked one. */
export const DEFAULT_BRAND_COLOR = "#6750A4";
const HEX = /^#[0-9a-fA-F]{6}$/;

type Env = Record<string, string | undefined>;

export function teamFromEnv(env: Env = process.env): Team {
  const n = Number(env.TEAM_NUMBER?.trim());
  const teamNumber = Number.isInteger(n) && n > 0 ? n : null;
  const color = env.TEAM_COLOR?.trim() ?? "";
  return {
    teamNumber,
    teamName: env.TEAM_NAME?.trim() || (teamNumber ? `Team ${teamNumber}` : "Our team"),
    brandColor: HEX.test(color) ? color.toLowerCase() : DEFAULT_BRAND_COLOR.toLowerCase(),
  };
}

/** How the team is named in titles, calendar feeds and messages: "Team 1619", else its name. */
export function teamLabel(t: Pick<Team, "teamNumber" | "teamName">): string {
  return t.teamNumber ? `Team ${t.teamNumber}` : t.teamName;
}

export const teamSchema = z.object({
  teamNumber: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 99999) {
        ctx.addIssue({ code: "custom", message: "Team number: a whole number, or blank." });
        return z.NEVER;
      }
      return n;
    }),
  teamName: z.string().trim().min(1, "Team name: required.").max(100, "Team name: 100 characters at most."),
  brandColor: z
    .string()
    .trim()
    .regex(HEX, "Brand color: a hex color such as #6f94e6.")
    .transform((c) => c.toLowerCase()),
});

export function validateTeam(input: Record<string, unknown>):
  | { ok: true; data: Team }
  | { ok: false; errors: string[] } {
  const r = teamSchema.safeParse({
    teamNumber: String(input.teamNumber ?? ""),
    teamName: String(input.teamName ?? ""),
    brandColor: String(input.brandColor ?? ""),
  });
  return r.success ? { ok: true, data: r.data } : { ok: false, errors: r.error.issues.map((i) => i.message) };
}
