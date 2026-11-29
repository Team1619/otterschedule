# Configuration

An OtterSchedule instance serves one team. It is set up in four places:

| What | Where | Who changes it |
| --- | --- | --- |
| Sign-in domain, secrets, the planners' Slack webhook | `.env` next to `compose.yaml` | the server admin |
| Team number, name and brand color | Planner → Team in the app; `TEAM_*` in `.env` are the starting values | planners |
| The season: dates, rules, subteams, shift templates, special dates | a season config file, loaded once with `setup-season`, then edited in the app | planners |
| People, their subteams and roles | the roster CSV: first import on the command line, later ones in the app | planners |

## Environment variables

Production reads `.env` next to `compose.yaml`; start from `.env.production.example`.
Development reads `.env` in the checkout; start from `.env.example`.

| Variable | Required | Notes |
| --- | --- | --- |
| `OTTERSCHEDULE_VERSION` | no | Image tag to run, e.g. `0.1.0`. Default `latest`. Pin a version in production |
| `APP_BIND`, `APP_PORT` | no | Where the app listens on the server. Default `127.0.0.1` and `3000` |
| `POSTGRES_PASSWORD` | yes | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | yes | The public address, e.g. `https://schedule.example.org` |
| `BETTER_AUTH_SECRET` | yes | `openssl rand -base64 32`. Changing it signs everyone out |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for sign-in | Google sign-in is off until both are set (see below) |
| `ROSTER_EMAIL_DOMAIN` | yes | Your Google Workspace domain, e.g. `example.org`. Roster emails must be on it |
| `SLACK_WEBHOOK_PLANNERS` | no | Incoming webhook for the planners' channel. Blank turns planner alerts off |
| `REMINDERS` | no | `off` stops the Slack reminders. Any other value, or none, leaves them on |
| `TEAM_NUMBER`, `TEAM_NAME`, `TEAM_COLOR` | no | Starting values for Planner → Team. The number is optional; the color is `#rrggbb` |
| `DEV_LOGIN` | dev only | `true` shows the "pick a fake user" buttons. `compose.yaml` never passes it to the app, and a server that gets it with `NODE_ENV=production` exits at startup |
| `DATABASE_URL` | dev only | Set by `compose.yaml` in production. In development it points at the Compose database on `localhost:5433` |
| `COMPOSE_FILE` | dev only | `.env.example` sets it to `compose.dev.yaml`, so plain `docker compose` runs the dev stack |

## Google sign-in

People sign in with their Google Workspace account. Only addresses on `ROSTER_EMAIL_DOMAIN`
that belong to an active person on the roster get in; anyone else is told to ask a planner.

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project (or use
   your team's), then configure the OAuth consent screen. "Internal" limits it to your
   Workspace domain, which is what you want.
2. Create an OAuth client ID of type **Web application**.
3. Add the authorized redirect URI `https://schedule.example.org/api/auth/callback/google`,
   with your own hostname.
4. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`,
   then restart the app (`docker compose up -d`).

The app asks only for `openid`, `email` and `profile`. For testing Google sign-in on a laptop,
make a second client with the redirect URI `http://localhost:3000/api/auth/callback/google`.

## Team settings

Planner → Team holds the team number (optional), the team name and the brand color. The team
is named "Team 1619" where it has a number, otherwise by its name, in the top bar, the
sign-in page, page titles and calendar feeds. The brand color seeds
the whole Material 3 color scheme, light and dark (see [DESIGN.md](../DESIGN.md)), so pick
the color your team already uses; the app keeps text readable whatever you choose.

Until a planner saves this page, the app uses `TEAM_NUMBER`, `TEAM_NAME` and `TEAM_COLOR`
from `.env`. With neither, the name is "Our team" and the color is Material 3's baseline
purple (`#6750A4`).

## Season config file

A JSON file describing one build season.
[`config/examples/team-1619/season.json`](../config/examples/team-1619/season.json) is a
complete example. Copy it, change it for your team, then load it:

```bash
docker compose exec -T app npx tsx scripts/setup-season.ts - < season.json
```

In development, `npm run setup:season -- season.json` does the same.

The file is checked before anything is written, and problems are listed by field. Loading it
creates the season, its subteams, shift templates and special dates, and generates the
shifts. It creates no people. A file with a new `name` starts a new season, which becomes
the active one. Loading a file whose `name` already exists only adds subteams that are new;
other changes in it are ignored, so make them in the app.

After the first load, planners change the season in the app: Planner → Season settings,
Shift templates, Special dates and Subteams. Changes to templates and special dates wait on
Planner → Calendar changes until a planner applies them.

| Field | Meaning |
| --- | --- |
| `name` | Unique season name, e.g. `"2026–27 Build Season"` |
| `timeZone` | IANA time zone the team meets in, e.g. `"America/Denver"`. Every time in the file is in it |
| `kickoff`, `startDate`, `endDate` | Dates, `YYYY-MM-DD` |
| `signupOpens`, `signupDeadline` | The deadline is the end of its day. `signupOpens` is recorded and shown to planners; people can sign up as soon as the shifts exist |
| `rules` | Optional. A rule left out takes its default (below) |
| `subteams` | Each has a `name`, and optionally `assistantLeadRequired` (default `false`), `requiredSkills` (skills someone on each shift must hold) and `memberTargets` (`min`, `goal`, `optimal`, `cap` members per shift) |
| `templates` | Weekly shifts: `name`, `weekdays` (0 = Sunday … 6 = Saturday), `startTime` and `endTime` (`HH:MM`), `code` (`M`, `A` or `E` for morning, afternoon, evening), `meals` (`LUNCH`, `DINNER`) |
| `specialDates` | `type` (`NO_MEETING` or `FULL_DAY`), `from`, `to`, `label` (required for full days), `mealsServed` (full days only, default `true`). Full days run the Saturday shifts |

A minimal file:

```json
{
  "name": "2026–27 Build Season",
  "timeZone": "America/Chicago",
  "kickoff": "2027-01-09",
  "startDate": "2027-01-04",
  "endDate": "2027-04-30",
  "signupOpens": "2026-12-01",
  "signupDeadline": "2026-12-31",
  "subteams": [{ "name": "Mechanical" }, { "name": "Programming" }],
  "templates": [
    { "name": "Weekday evening", "weekdays": [1, 2, 4], "startTime": "18:00", "endTime": "21:00", "code": "E", "meals": [] },
    { "name": "Saturday", "weekdays": [6], "startTime": "09:00", "endTime": "15:00", "code": "M", "meals": ["LUNCH"] }
  ],
  "specialDates": [{ "type": "NO_MEETING", "from": "2027-03-04", "to": "2027-03-07", "label": "Regional" }]
}
```

### Rules and their defaults

| Rule | Default | Meaning |
| --- | --- | --- |
| `minMentorsPerShift` | 2 | Fewer mentors than this flags the shift and alerts planners |
| `minShiftsPerWeek` | 3 | Weekly minimum for members |
| `leadMinShiftsPerWeek` | 4 | Weekly minimum for member leads and assistant leads |
| `maxShiftsPerWeek` | 7 | Weekly maximum for members (a warning) |
| `requiredWeekdays` | `[2, 4]` | Members need a shift on one of these days each week (by default Tuesday or Thursday). `[]` turns the check off |
| `minCalendarShiftsForWeeklyCheck` | 5 | Weeks with fewer shifts than this on the calendar skip the weekly checks |
| `lateDropWindowHours` | 24 | Drops this close to the start are marked late |
| `reminderTime` | `"18:00"` | When the Slack reminders go out, in team time |
| `deadlineReminderDays` | 3 | How many days before the signup deadline the signup reminder goes out |

What each rule does is in [business-rules.md](business-rules.md).

## Roster CSV

A header row, then one row per person:

```
name,email,kind,primary_subteam,secondary_subteams,lead_role,planner,meal_coordinator
Avery Example,avery.example@example.org,member,Fabrication,Drive Team,lead,,
Pat Mentor,pat.mentor@example.org,mentor,Robot Software,,lead mentor,yes,
Jo Parent,jo.parent@example.org,volunteer,,,,,yes
```

- `kind`: `member`, `mentor` or `volunteer`. `student` is also accepted and means member.
  Volunteers have no subteam and never sign up.
- `secondary_subteams`: separated by `;`.
- `lead_role`, on the primary subteam: `lead`, `assistant lead`, `lead mentor`, or blank.
- `planner`, `meal_coordinator`: `yes` (or `y`, `true`, `1`, `x`) or blank. Only mentors can
  be planners.
- Columns can come in any order; header names are not case-sensitive.
- Subteam names must match the app's (Planner → Subteams).

The first import runs on the command line, because nobody can sign in until the roster
exists; mark at least one mentor as a planner. It previews by default:

```bash
docker compose exec -T app npx tsx scripts/import-roster.ts - < roster.csv          # preview
docker compose exec -T app npx tsx scripts/import-roster.ts - --apply < roster.csv  # apply
```

Later imports happen in the app (Planner → Roster import), which lists every bad line and
shows the changes before saving. Either way:

- People are matched by email. A changed address is a new person: the old entry is
  deactivated.
- People missing from a new file are deactivated, never deleted. They can no longer sign in
  and their upcoming signups are dropped. Re-adding them reactivates them, but does not bring
  their dropped signups back.
- The import refuses a file with no planners, or one that removes the planner running it.
- A file that would deactivate a large part of the roster (more than 5 people and more than
  20%) needs confirming: a tick box in the app, `--allow-large` on the command line.
- Someone who becomes a volunteer loses their upcoming signups. Someone moved to another
  subteam keeps theirs, under the new subteam.

The CSV is real member data. Delete it from the server after importing.

## Slack

- **Planners' channel:** `SLACK_WEBHOOK_PLANNERS` in `.env`. Gets an alert when, after the
  signup deadline, a mentor's drop leaves a shift below the mentor minimum, and when an
  in-app roster import leaves upcoming shifts short of mentors.
- **Each subteam's channel:** an incoming webhook entered on Planner → Subteams, with a
  "send a test message" button. Gets drops after the deadline, the signup reminder and the
  day-before headcounts. Without a webhook, the subteam gets no reminders and its drop
  messages go to the planners' channel instead.

Slack channels include members, so messages name who dropped and which shift, never a reason
or a note. Only `https://hooks.slack.com` addresses are accepted. The subteam webhooks are
stored in the database, so treat backups as sensitive.
