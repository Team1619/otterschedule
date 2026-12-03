import { CopyField } from "@/components/copy-field";
import { buttonVariants, Disclosure, Icon } from "@/components/m3";
import type { FeedLinks } from "@/lib/calendar/subscribe";
import { cn } from "@/lib/utils";

/**
 * A calendar feed with one-tap ways to add it: Google Calendar, and the device's own calendar
 * app (webcal://), then the link to copy and the manual steps as a fallback.
 */
export function CalendarSubscribe({ links, testId = "calendar-url" }: { links: FeedLinks; testId?: string }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <a
          href={links.google}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "filled" }))}
          data-testid="add-to-google"
        >
          <Icon name="calendar_month" size={18} />
          Add to Google Calendar
        </a>
        <a href={links.webcal} className={cn(buttonVariants({ variant: "tonal" }))} data-testid="add-to-device">
          <Icon name="event_available" size={18} />
          Apple Calendar, Outlook or other app
        </a>
      </div>
      <p className="text-body-m text-on-surface-variant">
        Google Calendar&apos;s phone app can&apos;t add a calendar from a link: on a phone, the button opens Google Calendar
        on the web. It&apos;s easiest on a computer. Once added, it shows in the phone app too.
      </p>
      <CopyField value={links.url} testId={testId} />
      <Disclosure summary="Add it by hand" icon="info">
        <ul className="list-disc space-y-1 pl-5 text-body-m">
          <li>Google Calendar (on a computer): Other calendars → + → From URL → paste the link.</li>
          <li>iPhone: Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar.</li>
          <li>Outlook: Add calendar → Subscribe from web → paste the link.</li>
        </ul>
      </Disclosure>
    </div>
  );
}
