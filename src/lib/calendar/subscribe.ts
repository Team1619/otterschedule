/**
 * The ways to add a calendar feed: the plain link to copy, a webcal:// link that opens the
 * device's calendar app (Apple Calendar, Outlook and most others) and subscribes, and Google
 * Calendar's "Add this calendar?" page. Pure.
 *
 * Google's `cid` parameter is not documented but widely used: it takes the feed with
 * webcal:// in front, and Google fetches it over HTTPS. If Google ever drops it, the copied
 * link still works through "From URL".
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
  return { url, webcal, google: `https://calendar.google.com/calendar/render?cid=${webcal}` };
}
