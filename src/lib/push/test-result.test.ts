import { describe, expect, it } from "vitest";
import { testResult } from "./test-result";

const A = "https://fcm.googleapis.com/fcm/send/a";
const B = "https://fcm.googleapis.com/fcm/send/b";

describe("testResult", () => {
  it("counts the devices that got it", () => {
    expect(testResult([{ endpoint: A, result: "sent" }, { endpoint: B, result: "sent" }], A)).toEqual({ ok: true, message: "Sent to 2 devices.", thisDevice: true });
    expect(testResult([{ endpoint: A, result: "sent" }])).toEqual({ ok: true, message: "Sent to 1 device.", thisDevice: undefined });
  });

  it("says this device is off when the server has no subscription for it (issue #48)", () => {
    const r = testResult([], A);
    expect(r).toMatchObject({ ok: false, thisDevice: false });
    expect(r.message).toMatch(/^Not sent\. This device isn't on any more .* Turn it on again here\.$/);
    // Other devices still got it.
    expect(testResult([{ endpoint: B, result: "sent" }], A)).toMatchObject({ ok: true, thisDevice: false, message: expect.stringMatching(/^Sent to 1 device\. This device isn't on/) });
  });

  it("says this device is off when the push service says its subscription is gone", () => {
    expect(testResult([{ endpoint: A, result: "gone" }], A)).toMatchObject({ ok: false, thisDevice: false });
  });

  it("gives the push service's status when it turns the message down", () => {
    const r = testResult([{ endpoint: A, result: "failed", status: 403 }], A);
    expect(r).toMatchObject({ ok: false, thisDevice: true });
    expect(r.message).toMatch(/^Not sent: the push service turned it down \(403\)\. Turn notifications off and on again here/);
    expect(testResult([{ endpoint: B, result: "sent" }, { endpoint: A, result: "failed", status: 400 }], A).message).toMatch(/^Sent to 1 device\. Not to this one: the push service turned it down \(400\)/);
  });

  it("says when sending failed without an answer, and when there is no device at all", () => {
    expect(testResult([{ endpoint: A, result: "failed" }], A).message).toBe(
      "Not sent: something went wrong sending it. Try again in a minute; if it keeps happening, turn notifications off and on again here.",
    );
    expect(testResult([])).toEqual({ ok: false, message: "Not sent: no device has notifications on.", thisDevice: undefined });
  });
});
