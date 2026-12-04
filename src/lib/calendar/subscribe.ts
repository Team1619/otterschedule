/**
 * The ways to add a calendar feed: the plain link to copy, a webcal:// link that opens the
 * device's calendar app (Apple Calendar, Outlook and most others) and subscribes, and Google
 * Calendar's "Add this calendar?" page. Pure.
 *
 * Google's `cid` parameter is not documented but widely used. It gets the https:// link,
 * percent-encoded: Google's Android app reads a bare `cid=webcal://…` as a base64 calendar ID
 * and shows junk for its name, and with webcal:// Google fetches over plain http, follows the
 * redirect and then names the calendar after its link instead of the feed's name. Adding by
 * link works only in Google Calendar on a computer; the phone app shows the prompt but never
 * subscribes. If Google ever drops `cid`, the copied link still works through "From URL".
 */
export interface FeedLinks {
  /** The feed itself, to copy: https://host/cal/<token>.ics */
  url: string;
  /** Opens the device's calendar app and subscribes. */
  webcal: string;
  /** Opens Google Calendar with "Add this calendar?". */
  google: string;
}

export function feedLinks(base: string, token: string): FeedLinks {
  const url = `${base.replace(/\/$/, "")}/cal/${token}.ics`;
  const webcal = url.replace(/^https?:\/\//, "webcal://");
  return { url, webcal, google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(url)}` };
}
