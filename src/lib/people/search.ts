const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * People whose name or subteam has a word starting with each word typed, ignoring case and
 * accents: "kai", "lo ka" and "fab" all find Kai Lorem of Fabrication. Nothing typed finds nobody.
 */
export function findPeople<P extends { name: string; subteams: string[] }>(people: P[], query: string): P[] {
  const typed = fold(query).split(/\s+/).filter(Boolean);
  if (typed.length === 0) return [];
  return people.filter((p) => {
    const words = fold([p.name, ...p.subteams].join(" ")).split(/[\s-]+/);
    return typed.every((t) => words.some((w) => w.startsWith(t)));
  });
}
