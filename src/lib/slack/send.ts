import "server-only";

/**
 * Posts to Slack incoming webhooks. Sent only after the change is saved; a failure is logged
 * (without the URL, which is a secret) and never undoes or blocks the change. Disabled when
 * no webhook is set. Only https://hooks.slack.com URLs are used unless
 * SLACK_ALLOW_ANY_WEBHOOK=true (development and tests).
 */
export interface SlackMessage {
  webhook: string | null;
  text: string;
}

export function isAllowedWebhook(url: string, env: Record<string, string | undefined> = process.env): boolean {
  if (env.SLACK_ALLOW_ANY_WEBHOOK === "true" && env.NODE_ENV !== "production") return /^https?:\/\//.test(url);
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "hooks.slack.com" && u.pathname.startsWith("/services/");
  } catch {
    return false;
  }
}

export const plannersWebhook = () => process.env.SLACK_WEBHOOK_PLANNERS?.trim() || null;
export const appUrl = () => (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");

type Sender = (webhook: string, text: string) => Promise<void>;

const httpSender: Sender = async (webhook, text) => {
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Slack responded ${res.status}`);
};

let sender: Sender = httpSender;
/** Tests replace the sender to see what would be posted. */
export function setSlackSender(s: Sender | null) {
  sender = s ?? httpSender;
}

export type SlackResult = "sent" | "skipped" | "failed";

/** Posts each message; never throws. Returns what happened to each, in order. */
export async function sendSlack(messages: SlackMessage[]): Promise<SlackResult[]> {
  return Promise.all(
    messages.map(async (m): Promise<SlackResult> => {
      if (!m.webhook) return "skipped";
      if (!isAllowedWebhook(m.webhook)) {
        console.warn("Slack: webhook URL is not a Slack incoming webhook; not sent.");
        return "skipped";
      }
      try {
        await sender(m.webhook, m.text);
        return "sent";
      } catch (e) {
        console.warn("Slack: post failed:", e instanceof Error ? e.message : e);
        return "failed";
      }
    }),
  );
}
