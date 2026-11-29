import { headers } from "next/headers";
import { ActionForm } from "@/components/action-form";
import { Disclosure } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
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
    <section className="space-y-6">
      <PageHeader title="Calendar link for parents" back={{ href: "/", label: "Home" }}>
        A private link to your own shifts (times and subteam only) that your parents can add to Google Calendar or a
        phone. When you sign up, drop or a shift is cancelled, their calendar catches up by itself, but not at once:
        Google Calendar can take up to a day, phones a few hours. For today&apos;s changes, tell them yourself. Anyone
        with the link can see your schedule, so share it only with your family.
      </PageHeader>

      {url ? (
        <div className="space-y-4">
          <CopyField value={url} testId="calendar-url" />
          <Disclosure summary="How to add it" icon="info">
            <ul className="list-disc space-y-1 pl-5 text-body-m">
              <li>Google Calendar (on a computer): Other calendars → + → From URL → paste the link.</li>
              <li>iPhone: Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar.</li>
            </ul>
          </Disclosure>
          <ActionForm
            action={makeCalendarLink}
            submitLabel="Make a new link"
            submitVariant="outlined"
            submitIcon="refresh"
            confirm={{
              title: "Make a new link?",
              body: "The old link stops working, so anyone using it must add the new one.",
              confirmLabel: "Make a new link",
            }}
            testId="reset-link"
          />
        </div>
      ) : (
        <ActionForm action={makeCalendarLink} submitLabel="Make my calendar link" submitIcon="link" testId="make-link" />
      )}
    </section>
  );
}
