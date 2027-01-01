import { withDb } from "./helpers";

/**
 * The example season's signup deadline (Dec 31, 2026) passes in real time, and most tests are
 * about signing up before it. So the run uses a deadline late in the season, April 30, 2027,
 * and puts the saved one back at the end. Tests of what happens after it set their own.
 */
export default async function globalSetup() {
  const saved = await withDb(
    async (db) => (await db.query(`select id, "signupDeadline"::text as deadline from "Season" where "isActive"`)).rows[0] as { id: string; deadline: string },
  );
  const set = (deadline: string) => withDb((db) => db.query(`update "Season" set "signupDeadline" = $2::text::timestamp where id = $1`, [saved.id, deadline]));
  await set("2027-05-01 05:59:59"); // UTC: the end of April 30 in Denver
  return async () => {
    await set(saved.deadline);
  };
}
