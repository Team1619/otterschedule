import { requirePlanner } from "@/lib/session";

// A first line of defence only. Next.js can render a page without re-running its layouts, so
// every page under /planner and every server action also calls requirePlanner() itself
// (enforced by src/app/(app)/planner/guard.test.ts).
export default async function PlannerLayout({ children }: { children: React.ReactNode }) {
  await requirePlanner();
  return children;
}
