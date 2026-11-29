/**
 * Star Chart CSV: one row per person, one column per machine skill, "yes" where
 * the person is signed off. Columns: email, optional name, then the subteam's required
 * skills (case-insensitive). Pure.
 */
import { parseCsv } from "@/lib/roster/csv";

export interface StarChartRow {
  line: number;
  email: string;
  skills: string[];
}

const yes = (s: string | undefined) => ["yes", "y", "x", "true", "1", "✓"].includes((s ?? "").trim().toLowerCase());

export function readStarChart(text: string, requiredSkills: string[]): { rows: StarChartRow[]; errors: { line: number; message: string }[] } {
  const table = parseCsv(text);
  const errors: { line: number; message: string }[] = [];
  if (table.length === 0) return { rows: [], errors: [{ line: 1, message: "The file is empty." }] };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const skillByLower = new Map(requiredSkills.map((s) => [s.toLowerCase(), s]));
  if (!header.includes("email")) errors.push({ line: 1, message: 'Missing column "email".' });
  const unknown = header.filter((h) => h && h !== "email" && h !== "name" && !skillByLower.has(h));
  if (unknown.length) errors.push({ line: 1, message: `Unknown columns: ${unknown.join(", ")}. Skills are: ${requiredSkills.join(", ")}.` });
  const skillCols = header.map((h, i) => [skillByLower.get(h), i] as const).filter((x): x is [string, number] => !!x[0]);
  if (skillCols.length === 0 && !errors.length) errors.push({ line: 1, message: "No skill columns found." });
  const repeated = [...new Set(skillCols.map(([s]) => s).filter((s, i, all) => all.indexOf(s) !== i))];
  if (repeated.length) errors.push({ line: 1, message: `These skills have more than one column: ${repeated.join(", ")}.` });
  if (header.filter((h) => h === "email").length > 1) errors.push({ line: 1, message: 'More than one "email" column.' });
  if (errors.length) return { rows: [], errors };

  const emailCol = header.indexOf("email");
  const seen = new Map<string, number>();
  const rows: StarChartRow[] = [];
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const email = (cells[emailCol] ?? "").trim().toLowerCase();
    if (!email) return errors.push({ line, message: "Email is missing." });
    if (seen.has(email)) return errors.push({ line, message: `${email} is also on line ${seen.get(email)}.` });
    seen.set(email, line);
    rows.push({ line, email, skills: skillCols.filter(([, c]) => yes(cells[c])).map(([s]) => s) });
  });
  return { rows, errors };
}
