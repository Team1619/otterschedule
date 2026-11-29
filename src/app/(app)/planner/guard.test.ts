/**
 * Permission guard: every planner page and every planner server action must check planner
 * rights itself, before it touches the database. A layout check alone is not enough (Next.js
 * can render a page without re-running its layouts), and hiding a page never protects an action.
 *
 * Here requirePlanner() always refuses and any database access throws a different error, so a
 * page or action that reads data before checking fails this test.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({
  requirePlanner: vi.fn(async () => {
    throw new Error("NOT_A_PLANNER");
  }),
}));
const touched = () => {
  throw new Error("Database touched before the planner check");
};
vi.mock("@/lib/db", () => ({ prisma: new Proxy({}, { get: touched }) }));
vi.mock("@/lib/season", () => ({ getActiveSeason: touched }));

type Action = (prev: null, form: FormData) => Promise<unknown>;
type Page = (props: { params: Promise<{ id: string }>; searchParams: Promise<object> }) => unknown;

const actionModules = import.meta.glob<Record<string, Action>>("./**/actions.ts");
const pageModules = import.meta.glob<{ default: Page }>("./**/page.tsx");

describe("planner guard", () => {
  it("finds the planner pages and actions", () => {
    expect(Object.keys(actionModules).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(pageModules).length).toBeGreaterThanOrEqual(7);
  });

  for (const [file, load] of Object.entries(actionModules)) {
    it(`every action in ${file} checks planner rights first`, async () => {
      const mod = await load();
      const actions = Object.entries(mod).filter(([, fn]) => typeof fn === "function");
      expect(actions.length).toBeGreaterThan(0);
      for (const [name, action] of actions) {
        const form = new FormData();
        form.set("id", "some-id");
        await expect(action(null, form), name).rejects.toThrow("NOT_A_PLANNER");
      }
    });
  }

  for (const [file, load] of Object.entries(pageModules)) {
    it(`${file} checks planner rights itself`, async () => {
      const { default: Page } = await load();
      const render = async () =>
        Page({ params: Promise.resolve({ id: "some-id" }), searchParams: Promise.resolve({}) });
      await expect(render(), file).rejects.toThrow("NOT_A_PLANNER");
    });
  }
});
