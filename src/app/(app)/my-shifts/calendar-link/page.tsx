import { headers } from "next/headers";
import { ActionForm } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { CopyField } from "@/components/copy-field";
import { prisma } from "@/lib/db";
import { canHaveParentLink } from "@/lib/permissions";
import { requireAllowed } from "@/lib/session";
import { makeCalendarLink } from "./actions";

export const dynamic = "force-dynamic";

export default async function CalendarLinkPage() {
  // Reached from Home; members only.
  const viewer = await requireAllowed(canHaveParentLink);
  const me = await prisma.person.findUniqueOrThrow({ where: { id: viewer.id }, select: { calendarToken: true, calendarTokenAt: true } });
  const base = (process.env.BETTER_AUTH_URL ?? `http://${(await headers()).get("host") ?? "localhost:3000"}`).replace(/\/$/, "");
  const url = me.calendarToken ? `${base}/cal/${me.calendarToken}.ics` : null;

  return (
    <section className="space-y-4">
      <BackLink href="/" label="Home" />
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Calendar link for parents</h1>
        <p className="text-sm text-muted-foreground">
          A private link to your own shifts (times and subteam only) that your parents can add to Google Calendar or
          a phone. When you sign up, drop or a shift is cancelled, their calendar catches up by itself, but not at
          once: Google Calendar can take up to a day, phones a few hours. For today&apos;s changes, tell them
          yourself. Anyone with the link can see your schedule, so share it only with your family.
        </p>
      </div>

      {url ? (
        <div className="space-y-3">
          <CopyField value={url} testId="calendar-url" />
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">How to add it</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                Google Calendar (on a computer): Other calendars → + → From URL → paste the link.
              </li>
              <li>iPhone: Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar.</li>
            </ul>
          </details>
          <ActionForm
            action={makeCalendarLink}
            submitLabel="Make a new link"
            confirm="Make a new link? The old link stops working, so anyone using it must add the new one."
            testId="reset-link"
          />
        </div>
      ) : (
        <ActionForm action={makeCalendarLink} submitLabel="Make my calendar link" testId="make-link" />
      )}
    </section>
  );
}
