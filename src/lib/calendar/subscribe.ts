/**
 * The ways to add a calendar feed: the plain link to copy, a webcal:// link that opens the
 * device's calendar app (Apple Calendar, Outlook and most others) and subscribes, and Google
 * Calendar's "Add this calendar?" page. Pure.
 *
 * Google's `cid` parameter is not documented but widely used. It gets the webcal:// link,
 * percent-encoded:
 * - Google Calendar on the web refuses an https:// link there ("Unable to add calendar").
 * - Google's Android app reads a bare `cid=webcal://…` as a base64 calendar ID and shows junk
 *   for its name; encoded, it shows the link.
 * - Google fetches a webcal:// link over plain http, and a server that redirects to https
 *   (which it should: the link is the key) makes Google name the calendar after its link
 *   instead of the feed's name. The page says to rename it.
 * Adding by link works only in Google Calendar on a computer; the phone app shows the prompt
 * but never subscribes. If Google ever drops `cid`, the copied link still works through
 * "From URL".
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
  return { url, webcal, google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}` };
}
