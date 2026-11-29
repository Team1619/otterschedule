import { describe, expect, it } from "vitest";
import { seatsOf, seatsText } from "./mentor-seats";

describe("mentor seats", () => {
  it("fills seats up to the minimum and counts the rest as extra", () => {
    expect(seatsOf(0, 2)).toEqual({ filled: 0, open: 2, extra: 0, short: true });
    expect(seatsOf(1, 2)).toEqual({ filled: 1, open: 1, extra: 0, short: true });
    expect(seatsOf(2, 2)).toEqual({ filled: 2, open: 0, extra: 0, short: false });
    expect(seatsOf(5, 2)).toEqual({ filled: 2, open: 0, extra: 3, short: false });
  });

  it("follows another team's minimum", () => {
    expect(seatsOf(2, 3)).toEqual({ filled: 2, open: 1, extra: 0, short: true });
    expect(seatsOf(1, 1)).toEqual({ filled: 1, open: 0, extra: 0, short: false });
  });

  it("says the state in words, never by color alone", () => {
    expect(seatsText(1, 2)).toBe("1 of 2 mentors: needs 1 more");
    expect(seatsText(3, 2)).toBe("3 of 2 mentors");
    expect(seatsText(0, 1)).toBe("0 of 1 mentor: needs 1 more");
  });
});
