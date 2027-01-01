import { installDevClock } from "@/lib/dev-clock";
import { assertDevLoginSafe } from "@/lib/dev-login-guard";

// Runs once when the Next.js server starts. An unsafe configuration stops the process
// instead of leaving a server up that answers every request with an error.
export async function register() {
  try {
    assertDevLoginSafe();
    installDevClock();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    if (process.env.NEXT_RUNTIME === "nodejs") process.exit(1);
    throw error;
  }
  // Slack reminders: only in the Node.js server, never during a build.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { startReminderLoop } = await import("@/lib/reminders/run");
    startReminderLoop();
  }
}
