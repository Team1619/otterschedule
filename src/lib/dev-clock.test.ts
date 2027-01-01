import { describe, expect, it } from "vitest";
import { devClockStart, shiftedDate } from "./dev-clock";

const START = "2026-12-01T12:00:00-07:00";

describe("dev clock", () => {
  it("is off unless DEV_CLOCK is set", () => {
    expect(devClockStart({})).toBeNull();
    expect(devClockStart({ DEV_CLOCK: "", NODE_ENV: "production" })).toBeNull();
    expect(devClockStart({ DEV_CLOCK: START, NODE_ENV: "development" })).toBe(Date.UTC(2026, 11, 1, 19));
  });

  it("refuses to start in production", () => {
    expect(() => devClockStart({ DEV_CLOCK: START, NODE_ENV: "production" })).toThrow(/Refusing to start/);
  });

  it("refuses a value that is not an exact instant", () => {
    for (const value of ["soon", "2026-12-01", "2026-12-01T12:00:00", "2026-13-01T12:00:00Z"]) {
      expect(() => devClockStart({ DEV_CLOCK: value })).toThrow(/DEV_CLOCK must be/);
    }
  });

  it("moves now, keeps it running, and leaves other dates alone", async () => {
    const offset = Date.parse(START) - Date.now();
    const Shifted = shiftedDate(Date, offset);
    const first = Shifted.now();
    expect(Math.abs(first - Date.parse(START))).toBeLessThan(5_000);
    expect(new Shifted().toISOString()).toMatch(/^2026-12-01T19:0/);
    expect(Shifted()).toContain("2026");
    await new Promise((r) => setTimeout(r, 20));
    expect(new Shifted().getTime()).toBeGreaterThan(first);

    expect(new Shifted("2027-02-09T00:00:00Z").toISOString()).toBe("2027-02-09T00:00:00.000Z");
    expect(new Shifted(2027, 1, 9).getMonth()).toBe(1);
    expect(Shifted.UTC(2027, 0, 1)).toBe(Date.UTC(2027, 0, 1));
    // Libraries check `instanceof Date` on both kinds.
    expect(new Shifted()).toBeInstanceOf(Date);
    expect(new Date()).toBeInstanceOf(Shifted);
  });
});
