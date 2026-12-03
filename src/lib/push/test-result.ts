import type { Delivery } from "./send";

const devices = (n: number) => `${n} ${n === 1 ? "device" : "devices"}`;

/**
 * What Settings says after "Send a test", from how each device went. `endpoint` is the browser
 * in hand: when the server has no subscription for it (forgotten, or just found gone), it is
 * not on, whatever the browser thinks, and `thisDevice` is false so it shows as off. Pure.
 */
export function testResult(results: Delivery[], endpoint?: string): { ok: boolean; message: string; thisDevice?: boolean } {
  const mine = endpoint ? results.find((r) => r.endpoint === endpoint) : undefined;
  const thisDevice = endpoint ? mine !== undefined && mine.result !== "gone" : undefined;
  const sent = results.filter((r) => r.result === "sent").length;
  const off = "This device isn't on any more (the push service ended it, or notifications were turned off everywhere). Turn it on again here.";

  if (sent) {
    const message = `Sent to ${devices(sent)}.`;
    if (thisDevice === false) return { ok: true, message: `${message} ${off}`, thisDevice };
    if (mine?.result === "failed") return { ok: true, message: `${message} Not to this one: ${refused(mine.status)}`, thisDevice };
    return { ok: true, message, thisDevice };
  }
  if (thisDevice === false) return { ok: false, message: `Not sent. ${off}`, thisDevice };
  const failed = mine ?? results.find((r) => r.result === "failed");
  if (failed) return { ok: false, message: `Not sent: ${refused(failed.status)}`, thisDevice };
  return { ok: false, message: "Not sent: no device has notifications on.", thisDevice };
}

function refused(status?: number) {
  return status
    ? `the push service turned it down (${status}). Turn notifications off and on again here; if that doesn't help, tell whoever runs OtterSchedule.`
    : "something went wrong sending it. Try again in a minute; if it keeps happening, turn notifications off and on again here.";
}
