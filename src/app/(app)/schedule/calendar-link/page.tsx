import { ActionForm } from "@/components/action-form";
import { CalendarSubscribe } from "@/components/calendar-subscribe";
import { PageHeader } from "@/components/page-header";
import { feedLinks } from "@/lib/calendar/subscribe";
import { prisma } from "@/lib/db";
import { canHaveCalendarLink } from "@/lib/permissions";
import { requireAllowed } from "@/lib/session";
import { appUrl } from "@/lib/slack/send";
import { makeCalendarLink } from "./actions";

export const dynamic = "force-dynamic";

/** My calendar: a private feed of one's own shifts, for anyone who signs up. Reached from Home and Settings. */
export default async function CalendarLinkPage() {
  const viewer = await requireAllowed(canHaveCalendarLink);
  const me = await prisma.person.findUniqueOrThrow({ where: { id: viewer.id }, select: { calendarToken: true } });
  const links = me.calendarToken ? feedLinks(appUrl(), me.calendarToken) : null;

  return (
    <section className="space-y-6">
      <PageHeader title="My calendar" back={{ href: "/", label: "Home" }}>
        Your own shifts, with times and subteam, in Google Calendar, Apple Calendar or Outlook. When you sign up, drop or a
        shift is cancelled, the calendar catches up by itself, but not at once: Google Calendar can take up to a day,
        phones a few hours. Schedule always has the latest.
      </PageHeader>
      {viewer.kind === "MEMBER" && (
        <p className="text-body-m text-on-surface-variant" data-testid="parents-note">
          You can share this link with your parents so your shifts show in their calendar too. For today&apos;s changes,
          tell them yourself.
        </p>
      )}
      <p className="text-body-m text-on-surface-variant">
        Anyone with the link can see your schedule, so share it only with people you trust. Making a new link turns the old
        one off.
      </p>

      {links ? (
        <div className="space-y-4">
          <CalendarSubscribe links={links} />
          <ActionForm
            action={makeCalendarLink}
            submitLabel="Make a new link"
            submitVariant="outlined"
            submitIcon="refresh"
            confirm={{
              title: "Make a new link?",
              body: "The old link stops working, so every calendar using it must add the new one.",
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
