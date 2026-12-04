/**
 * Push subscription endpoints the server will post to: the browsers' push services only, so a
 * made-up subscription cannot point the server at an address of someone's choosing. Pure.
 */
// jmtN.google.com is Google's push service too: Chromium builds without Google's API keys
// (Thorium, for one) get their addresses there, and it answers exactly like fcm.googleapis.com.
const HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^jmt\d{1,3}\.google\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[\w-]+\.notify\.windows\.com$/];

export function isPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}
