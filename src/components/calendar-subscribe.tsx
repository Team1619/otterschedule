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
      <p className="text-body-m text-on-surface-variant" data-testid="google-phone-note">
        Add it to Google Calendar on a computer: Google&apos;s phone app shows the calendar but doesn&apos;t add it. Google
        names it after its link; to give it a better name, open its settings in Google Calendar and rename it. Then, to
        see it on your phone, open the Google Calendar app → Settings → the calendar&apos;s name → turn on Sync.
      </p>
      <CopyField value={links.url} testId={testId} />
      <Disclosure summary="Add it by hand" icon="info">
        <ul className="list-disc space-y-1 pl-5 text-body-m">
          <li>
            Google Calendar (on a computer): Other calendars → + → From URL → paste the link. On your phone, turn on Sync for
            it in the app&apos;s Settings.
          </li>
          <li>iPhone: Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar.</li>
          <li>Outlook: Add calendar → Subscribe from web → paste the link.</li>
        </ul>
      </Disclosure>
    </div>
  );
}
