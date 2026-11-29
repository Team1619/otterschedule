/**
 * Permission guard for the shared views (Coverage, Calendar, My subteam, Meals): every page
 * checks who is signed in before it touches the database. Same idea as planner/guard.test.ts.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/session", () => ({
  requireAllowed: vi.fn(async () => {
    throw new Error("NOT_ALLOWED");
  }),
  requirePlanner: vi.fn(async () => {
    throw new Error("NOT_ALLOWED");
  }),
}));
const touched = () => {
  throw new Error("Database touched before the access check");
};
vi.mock("@/lib/db", () => ({ prisma: new Proxy({}, { get: touched }) }));
vi.mock("@/lib/season", () => ({ getActiveSeason: touched }));
// The app shell imports sign-out, which loads the auth library; it is not under test here.
vi.mock("@/lib/auth", () => ({ auth: {} }));

type Page = (props: { params: Promise<object>; searchParams: Promise<object> }) => unknown;
const pages = {
  ...import.meta.glob<{ default: Page }>("./coverage/**/page.tsx"),
  ...import.meta.glob<{ default: Page }>("./calendar/**/page.tsx"),
  ...import.meta.glob<{ default: Page }>("./subteam/**/page.tsx"),
  ...import.meta.glob<{ default: Page }>("./meals/**/page.tsx"),
};

type Action = (prev: null, form: FormData) => Promise<unknown>;
const actionModules = import.meta.glob<Record<string, Action>>("./subteam/**/actions.ts");
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

describe("shared views guard", () => {
  for (const [file, load] of Object.entries(actionModules)) {
    it(`every action in ${file} checks access first`, async () => {
      const actions = Object.entries(await load()).filter(([, fn]) => typeof fn === "function");
      expect(actions.length).toBeGreaterThanOrEqual(2);
      for (const [name, action] of actions) {
        const form = new FormData();
        form.set("subteamId", "x");
        await expect(action(null, form), name).rejects.toThrow("NOT_ALLOWED");
      }
    });
  }

  it("finds the pages", () => {
    expect(Object.keys(pages).length).toBeGreaterThanOrEqual(5);
  });
  for (const [file, load] of Object.entries(pages)) {
    it(`${file} checks access itself`, async () => {
      const { default: Page } = await load();
      const render = async () => Page({ params: Promise.resolve({ id: "x" }), searchParams: Promise.resolve({}) });
      await expect(render(), file).rejects.toThrow("NOT_ALLOWED");
    });
  }
});
