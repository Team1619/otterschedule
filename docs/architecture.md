# Architecture

## Stack

| Part | What |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript. Pages are server components; changes go through server actions |
| Database | PostgreSQL 18 through Prisma 7 (`prisma/schema.prisma`; the client is generated into `src/generated/`) |
| Sign-in | Better Auth with Google and any OpenID Connect provider (set up on Admin → Sign-in), limited to verified accounts on `ROSTER_EMAIL_DOMAIN` and the active roster. A dev-only fake-user login for development |
| UI | Tailwind CSS v4 with Material 3 tokens and the app's own components in `src/components/m3/`. See [DESIGN.md](../DESIGN.md) |
| Tests | Vitest for unit and database tests, Playwright with axe for end-to-end and accessibility |
| Running | One container image (`Dockerfile`) plus PostgreSQL, through Docker Compose |

## Repository layout

```
src/app/              routes: (app)/ is the signed-in app, login/, cal/ (calendar feeds),
                      healthz/, api/auth/, dev/components/ (component gallery, dev only)
src/components/       app components; m3/ is the Material 3 component set
src/lib/rules/        business rules, pure functions with unit tests
src/lib/permissions.ts  who may see and do what
src/lib/signups/      signup policy, the signup service, repeat weekly
src/lib/calendar/     season generator, calendar views, iCal feeds
src/lib/roster/       roster CSV parsing and import
src/lib/reminders/    Slack reminder planning and the reminder loop
src/lib/slack/        message texts and the webhook sender
src/lib/push/         push notification topics, texts and the Web Push sender
src/lib/theme/        color scheme generation from the team's brand color
src/lib/season-config.ts, team-config.ts   season file format, team identity
prisma/               schema, migrations, fake seed data
scripts/              setup-season, import-roster, backup, restore, build-icons
config/examples/      an example team's season and team settings
e2e/                  Playwright tests
docker/               container entrypoints
```

## How a request works

1. `getViewer()` (`src/lib/session.ts`) turns the Better Auth session into a **Viewer**: the
   person, their kind, flags and subteam memberships. A signed-in account whose person is
   missing or inactive gets nothing. This runs on every request.
2. The page asks `src/lib/permissions.ts` whether the viewer may open it, and loads only the
   fields that viewer may see. Navigation uses the same functions, so hiding a link and
   refusing the page never disagree.
3. A form posts to a server action. The action checks permission again, takes the acting
   person from the session (never from the form), and calls a service.
4. The service (for example `src/lib/signups/service.ts`) runs one database transaction:
   it reads current state, applies the policy (`policy.ts`), computes rule warnings, writes,
   and records an audit row.
5. Slack messages are sent only after the transaction commits. A Slack failure is logged and
   never undoes the change.

Rules and policy are pure functions on plain data: no database, no clock (the time is passed
in). That is why they can be unit-tested against a real season calendar.

## Data model

| Model | Holds |
| --- | --- |
| `Person` | A roster entry: name, email, kind (member, mentor, volunteer), planner and meal coordinator flags, active, the private calendar token, diets and food allergies (`FoodOption` keys). Linked to a Better Auth `User` on first sign-in |
| `SubteamMembership` | A person on a subteam: primary or not, and their role there (none, lead, assistant lead, lead mentor) |
| `TeamSettings` | The one row for team number, name and brand color |
| `Season` | Name, dates, signup deadline, time zone and rule thresholds. One season is active |
| `Subteam` | Per season: name, Slack webhook, member targets, required skills, subteam feed token |
| `ShiftTemplate` | A weekly shift: weekdays, times, code (M, A, E), meals |
| `SpecialDate` | No meeting, full day (with meals on or off) or exception (a one-off shift with its own times) |
| `Shift` | A generated shift: date, UTC start and end, code, meals, open or cancelled, and whether a planner overrode it |
| `Signup` | One person on one shift under one subteam: planned or dropped (attended and no-show are reserved for attendance, not used yet), reason (sick, conflict, or running late on a kept shift), note, who created it, and the Repeat weekly run that added it |
| `RepeatRun` | One Repeat weekly application: whose, how many it added, and when it was undone |
| `FoodOption` | An allergy or diet on the team's lists: a key that never changes, a label, and its place in the list |
| `QualificationGrant` | A skill sign-off from the latest skills CSV import |
| `SentReminder` | Which Slack reminders went out, so a restart never repeats one |
| `AuditLog` | Who did what to which record, and when |

Signups are never deleted, except by undoing a Repeat weekly run: a drop sets the status, so
the history stays. Shifts with signups
are never deleted either (the foreign key is `ON DELETE RESTRICT`); they are cancelled.
Hand-written CHECK constraints at the end of the `init` migration cover what Prisma cannot
express, such as "only mentors can be planners" and "an exception always has its times".

## Season generator

`src/lib/calendar/generate.ts` holds two pure functions:

- **`planSeason`** works out which shifts should exist. For each date in the season, in the
  season's time zone: a no-meeting date gets none; a full day gets the Saturday templates
  instead of its own weekday's; any other date gets every template for its weekday. Each
  exception adds its own shift on top. Each planned shift has a stable key
  (`template:<id>:<date>` or `exception:<id>`) and UTC times computed per date, so daylight
  saving changes are handled.
- **`reconcile`** compares that plan with the shifts in the database and returns what to
  create, update, reopen, cancel and delete. Only shifts that have not started take part.
  A planned shift that differs is updated in place, keeping its signups. A shift no longer
  planned is deleted if it has no signup rows at all, otherwise cancelled. A shift a planner
  edited by hand is left alone while it is still planned.

`applyGeneration` (`src/lib/calendar/apply.ts`) runs both inside one transaction under a
Postgres advisory lock, so two planners cannot apply at once, and recomputes the plan there
instead of trusting the preview the planner saw. Editing templates or special dates never
touches shifts by itself: Planner → Calendar changes shows the diff and applies it. Running
it twice changes nothing.

## Repeat weekly

`planRepeat` (`src/lib/signups/repeat.ts`) is pure. The person picks **slots**: a template on
one of its weekdays, such as "Tuesday, Weekday evening". A future open shift matches a slot
when it comes from that template on that weekday. Full days take their shifts from the
Saturday templates, so they never match a weekday slot and are listed as skipped; exceptions
have no template and never match.

It only adds. A shift the person already has a signup row for, planned or dropped, is left
as it is, so a shift they dropped stays dropped. The preview lists what will be added, what
is skipped and why, dates past a subteam's cap, and the weeks that will still break a weekly
rule. Slots show the template's times (`slotLabel`); the picker counts upcoming dates whose
shift runs other times (a calendar change or a special date moved it), and the preview names
those dates with their own times. Applying recomputes the plan on the server, checks each
signup against the policy, and writes them in one transaction with an audit row each. No
pattern is stored, but each application is: a `RepeatRun` row, which the signups it created
point to (`Signup.repeatRunId`), so the run can be undone.

`undoRepeat` deletes the run's signups that are still planned on shifts that have not started
(an undo is not a drop, so there is no history to keep) and stamps `undoneAt`. A re-signup
clears `repeatRunId`, so an undo never removes a shift the person chose again by hand.

Stop repeating is the reverse plan: `planStop` takes the person's planned signups on the
picked slots' open, not-started shifts, whatever added them. `stopRepeat` drops them in one
transaction like single drops (status, reason, `droppedAt`, an audit row each). After the
deadline it sends one Slack message and one push per subteam (`bulkDropAlert`,
`subteamBulkDropPush`) instead of one per shift, and the mentor-short alert for each shift.

## Sign-in providers

Admins set up providers on Admin → Sign-in; they are stored in `AuthProvider`, with the client
secret sealed with AES-256-GCM under a key derived from `BETTER_AUTH_SECRET`
(`src/lib/sign-in/secret-box.ts`). `buildAuth(providers)` in `src/lib/auth.ts` makes a Better
Auth instance with Google as a social provider and every OpenID Connect provider through the
`genericOAuth` plugin, all calling back to `/api/auth/callback/<id>`. `getAuth()`
(`src/lib/sign-in/runtime.ts`) reads the table on each sign-in request and rebuilds the
instance only when the providers change, so an admin's edit applies at once without a restart.
Sessions, sign-out and the dev login use the plain instance from the environment.

Whatever the provider, `mapProfile` (`src/lib/sign-in/providers.ts`) marks an account verified
only when its email is on `ROSTER_EMAIL_DOMAIN` and the provider says it is verified (Google:
from the team's Workspace), or the admin trusts that provider's addresses. Better Auth's hooks
then refuse unverified accounts and anyone not active on the roster.

## Calendar feeds

`/cal/<token>.ics` serves iCal. A token is 32 random bytes (43 URL-safe characters) on a
person (My calendar) or a subteam (the subteam feed). Resetting replaces the token, so
the old address stops working. Unknown tokens and inactive people get a 404. Cancelled and
dropped shifts leave the feed.

## Push notifications

Web Push with VAPID, through the `web-push` library. The server's key pair is made on first
use and kept in `AppSettings`, the private key sealed with `BETTER_AUTH_SECRET` like the
sign-in providers' secrets; if it can no longer be unsealed, a new pair is made and every
`PushSubscription` is dropped, so people turn notifications on again. Settings registers
`public/sw.js` (it only shows notifications and opens the app on a tap; it caches nothing)
and saves the browser's subscription. The server posts only to the browsers' push services
(`src/lib/push/endpoint.ts`), never to an address a client supplies. Pushes go out after the
change commits, alongside the Slack messages, and a push service's 404 or 410 deletes the
subscription. Any other refusal is logged with the service's host, status and answer (never
the device's address), and "Send a test" shows the status. A browser keeps its subscription
when the server forgets it (turned off everywhere, a new key, gone), so Settings shows a
device as on only when the server still has its subscription for the person signed in
(`isPushDeviceOn`) and it was made with the current key. iPhones and iPads need the app added to the Home Screen first; `manifest.ts`
makes that possible.

## Reminders

`src/instrumentation.ts` starts a loop in the Node.js server that wakes every 10 minutes.
`src/lib/reminders/plan.ts` (pure) decides which reminders are due for each subteam with a
webhook, and `SentReminder` records each one sent. A reminder is only due between its time
and midnight that day, so a late restart never sends yesterday's. `REMINDERS=off` disables
the loop.

## Theme

`src/lib/theme/scheme.ts` generates the Material 3 color scheme from the team's brand color
with `@material/material-color-utilities` (the Fidelity variant): light, dark and a
higher-contrast variant, with text on containers lifted toward 7:1. The root layout renders
the scheme into a `<style>` tag on the server, and a cookie picks light, dark or the device
setting, so the first paint already has the right colors.

## Startup and safety

- The container entrypoint runs `prisma migrate deploy`, then starts the server. Production
  never seeds data; the dev entrypoint seeds the fake roster into an empty database.
- `src/instrumentation.ts` calls `assertDevLoginSafe()` first: if `DEV_LOGIN=true` while
  `NODE_ENV=production`, the server exits instead of starting.
- It then starts the dev clock if `DEV_CLOCK` is set; in production the server exits instead.
- Next.js refuses a server action whose `Origin` does not match the host, so a form posted
  from another site fails. `next.config.ts` adds security headers (frame denial, HSTS in
  production) and keeps `/cal/` requests out of the request log.
- `/healthz` reports whether the app can reach the database.

## Tests

| Command | What runs |
| --- | --- |
| `npm run check` | TypeScript, ESLint and the unit tests (`*.test.ts`): rules, permissions, generator, repeat weekly, CSV parsing, feeds, theme |
| `npm run test:db` | Database tests (`*.dbtest.ts`) against the Compose database: the signup service, roster import, sign-in, reminders |
| `npm run test:e2e` | Playwright against the running dev stack: signup, drop and planner flows, privacy (who sees reasons and emails), wording, and axe WCAG 2.2 AA checks on every screen in light and dark |

CI runs all three on every pull request ([releasing.md](releasing.md)).

### The dev clock

The example season has fixed dates, and the tests sign up for, drop and count its shifts. So
that they pass whatever the real date is, the dev stack, the dev seed and the database tests
start at `DEV_CLOCK` (`2026-12-01T12:00:00-07:00`, before the signup deadline and the season)
and run on from there (`src/lib/dev-clock.ts`).

- It changes JavaScript's `Date` in that process: page dates, deadlines, the 10-minute undo
  window, sessions, which reminders are due, and the timestamps Prisma writes. Timers, such as
  the reminder loop's 10 minutes, and Postgres's own `now()` keep real time, so don't compare
  `now()` in raw SQL with a date the app uses.
- Restarting the app goes back to the start. Do that if the stack has been up for about a month
  and the simulated date has passed the signup deadline. Rows from before the restart can then
  look newer than new ones; `docker compose down -v` starts over.
- Set `DEV_CLOCK=` (empty) in `.env` to run on the real date, or to another moment to see the app
  then. Use the real date to try push notifications on a real device, since push services refuse
  messages signed with an expired time. The end-to-end tests need the default.
- It never runs in production: the server refuses to start with `DEV_CLOCK` set.
