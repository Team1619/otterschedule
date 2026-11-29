/** Writing CSV safely. Pure. */

/** One field: quoted when needed; formula-looking values are neutralized for spreadsheets. */
export function csvField(v: string): string {
  // A cell starting with = + - @ (or tab/CR) can run as a formula in Excel or Sheets.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}
