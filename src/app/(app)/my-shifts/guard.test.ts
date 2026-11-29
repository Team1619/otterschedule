/**
 * Permission guard for the self-service area: every Sign up page and action must check who
 * is signed in (requireAllowed) before it touches the database, and must take the person
 * from the session. Same idea as planner/guard.test.ts.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/session", () => ({
  requireAllowed: vi.fn(async () => {
    throw new Error("NOT_SIGNED_IN");
  }),
  requirePlanner: vi.fn(async () => {
    throw new Error("NOT_SIGNED_IN");
  }),
}));
const touched = () => {
  throw new Error("Database touched before the access check");
};
vi.mock("@/lib/db", () => ({ prisma: new Proxy({}, { get: touched }) }));
vi.mock("@/lib/season", () => ({ getActiveSeason: touched }));

type Action = (prev: null, form: FormData) => Promise<unknown>;
type Page = (props: { params: Promise<object>; searchParams: Promise<object> }) => unknown;

const actionModules = import.meta.glob<Record<string, Action>>("./**/actions.ts");
const pageModules = import.meta.glob<{ default: Page }>("./**/page.tsx");

describe("my-shifts guard", () => {
  it("finds the pages and actions", () => {
    expect(Object.keys(actionModules).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(pageModules).length).toBeGreaterThanOrEqual(3);
  });

  for (const [file, load] of Object.entries(actionModules)) {
    it(`every action in ${file} checks access first`, async () => {
      const actions = Object.entries(await load()).filter(([, fn]) => typeof fn === "function");
      expect(actions.length).toBeGreaterThanOrEqual(1);
      for (const [name, action] of actions) {
        const form = new FormData();
        form.set("signupId", "x");
        form.set("reason", "SICK");
        await expect(action(null, form), name).rejects.toThrow("NOT_SIGNED_IN");
      }
    });
  }

  for (const [file, load] of Object.entries(pageModules)) {
    it(`${file} checks access itself`, async () => {
      const { default: Page } = await load();
      const render = async () => Page({ params: Promise.resolve({}), searchParams: Promise.resolve({}) });
      await expect(render(), file).rejects.toThrow("NOT_SIGNED_IN");
    });
  }
});
