import { describe, expect, it } from "vitest";
import { feedLinks } from "./subscribe";

const token = "a".repeat(40) + "_-Z";

describe("feedLinks", () => {
  it("builds the copy link, the webcal link and Google's add link from the public address", () => {
    expect(feedLinks("https://shifts.example.org/", token)).toEqual({
      url: `https://shifts.example.org/cal/${token}.ics`,
      webcal: `webcal://shifts.example.org/cal/${token}.ics`,
      google: `https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Fshifts.example.org%2Fcal%2F${token}.ics`,
    });
  });

  it("keeps a port and a path prefix, and swaps http too", () => {
    expect(feedLinks("http://localhost:3000", token).webcal).toBe(`webcal://localhost:3000/cal/${token}.ics`);
    expect(feedLinks("https://example.org/otter", token).url).toBe(`https://example.org/otter/cal/${token}.ics`);
  });
});
