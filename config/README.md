# Configuration

An OtterSchedule instance is set up for one team in three places:

| What | Where | Who changes it |
| --- | --- | --- |
| Sign-in domain, secrets, Slack planners' webhook | `.env` next to the compose file (see `.env.production.example`) | the server admin |
| Team number, name and brand color | Planner → Team in the app. `TEAM_NUMBER`, `TEAM_NAME` and `TEAM_COLOR` in `.env` are the starting values | planners |
| The season: dates, rules, subteams, shift templates, special dates | a season config file, loaded once with `setup:season`, then edited in the app (Planner → Season settings, Shift templates, Special dates, Subteams) | planners |

## Season config file

A JSON file describing one build season. `config/examples/team-1619/season.json` is a
complete example. Copy it and change it for your team, then load it:

```bash
docker compose -f docker-compose.prod.yml exec -T app npx tsx scripts/setup-season.ts - < season.json
```

The file is checked before anything is written; problems are listed by field. Loading the
same file again changes nothing. A season with a new `name` becomes the active season.

| Field | Meaning |
| --- | --- |
| `name` | Unique season name, e.g. `"2026–27 Build Season"` |
| `timeZone` | IANA time zone the team meets in, e.g. `"America/Denver"`; all times in the file are in it |
| `kickoff`, `startDate`, `endDate` | Dates, `YYYY-MM-DD` |
| `signupOpens`, `signupDeadline` | Signup opens at the start of the first day and closes at the end of the second |
| `rules` | Optional; any rule left out takes its default (below) |
| `subteams` | `name`; optional `assistantLeadRequired` (default `false`), `requiredSkills` (skills one person on each shift must hold), `memberTargets` (`min`, `goal`, `optimal`, `cap` members per shift) |
| `templates` | Weekly shifts: `name`, `weekdays` (0 = Sunday … 6 = Saturday), `startTime`, `endTime` (`HH:MM`), `code` (`M`, `A` or `E`: morning, afternoon, evening), `meals` (`LUNCH`, `DINNER`) |
| `specialDates` | `type` (`NO_MEETING` or `FULL_DAY`), `from`, `to`, `label` (required for full days), `mealsServed` (full days, default `true`). Full days run the Saturday shifts. |

### Rules and their defaults

| Rule | Default | Meaning |
| --- | --- | --- |
| `minMentorsPerShift` | 2 | Fewer mentors than this flags the shift and alerts planners |
| `minShiftsPerWeek` | 3 | Member weekly minimum |
| `leadMinShiftsPerWeek` | 4 | Weekly minimum for member leads and assistant leads |
| `maxShiftsPerWeek` | 7 | Member weekly maximum (a warning) |
| `requiredWeekdays` | `[2, 4]` | Members need a shift on one of these days each week (Tuesday or Thursday); `[]` turns it off |
| `minCalendarShiftsForWeeklyCheck` | 5 | Weeks with fewer shifts on the calendar skip the weekly checks |
| `lateDropWindowHours` | 24 | Drops this close to the start are marked late |
| `reminderTime` | `"18:00"` | When the Slack reminders go out, team time |
| `deadlineReminderDays` | 3 | Days before the signup deadline for the signup reminder |

## Team 1619 example

`config/examples/team-1619/` holds Team 1619's real season layout (`season.json`) and team
settings (`team.env`). The development stack and the tests use them, with a fake roster.
