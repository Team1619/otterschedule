# Deploying OtterSchedule

The app is two containers, `app` (the published image `ghcr.io/team1619/otterschedule`) and
`db` (PostgreSQL 18), started with `compose.yaml` on a server. Put it behind a reverse proxy or tunnel at your public
hostname (this guide uses `https://schedule.example.org`): the app listens on `127.0.0.1:3000`
on the server, and the database is not published at all.

## What the app needs from you

| Item | Where it goes |
| --- | --- |
| Google OAuth client (web), redirect URI `https://schedule.example.org/api/auth/callback/google`, scopes openid, email, profile | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` in `.env` |
| Reverse proxy or tunnel: `schedule.example.org` → `http://localhost:3000`, passing the public Host header through | proxy or tunnel config on the server |
| Slack incoming webhook for the planners' channel | `SLACK_WEBHOOK_PLANNERS` in `.env` |
| Slack incoming webhook for each subteam's channel (optional; late drops go to planners otherwise) | entered in the app: Planner → Subteams |
| A place for nightly backups (copied off the server) | `BACKUP_DIR` for `scripts/backup.sh` |

A separate dev OAuth client with redirect URI `http://localhost:3000/api/auth/callback/google`
is useful for testing Google sign-in on a laptop.

## Environment variables (`.env` next to `compose.yaml`)

Copy `.env.production.example` to `.env` and fill it in. Keep a copy in your password
manager. Never commit it.

| Variable | Notes |
| --- | --- |
| `OTTERSCHEDULE_VERSION` | the release to run, e.g. `1.2.3`; `latest` follows every release |
| `APP_BIND`, `APP_PORT` | where the app listens on the server; default `127.0.0.1:3000` |
| `POSTGRES_PASSWORD` | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | `https://schedule.example.org` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32`; changing it signs everyone out |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in is off until both are set |
| `ROSTER_EMAIL_DOMAIN` | `example.org` (your team's Google Workspace domain) |
| `SLACK_WEBHOOK_PLANNERS` | blank disables planner alerts |
| `REMINDERS` | set to `off` to stop the Slack reminders; otherwise on |
| `TEAM_NUMBER`, `TEAM_NAME`, `TEAM_COLOR` | starting values for Planner → Team (number optional, color `#rrggbb`) |

Do not set `DEV_LOGIN`: the server refuses to start if `DEV_LOGIN=true` in production.

## First install

The server needs Docker with the Compose plugin, and a few files from the repository:
`compose.yaml`, `.env.production.example`, and `scripts/backup.sh` and `scripts/restore.sh`
for backups. A clone is the simplest way to get them:

```bash
git clone https://github.com/Team1619/otterschedule.git /opt/otterschedule && cd /opt/otterschedule
cp .env.production.example .env        # then edit .env
docker compose pull
docker compose up -d
docker compose exec -T app npx tsx scripts/setup-season.ts - < season.json
```

`setup-season` reads your season config file (see [config/README.md](config/README.md); start from
`config/examples/team-1619/season.json`), creates the season, its subteams, shift templates and
special dates, and generates the shifts. It creates no people. Re-running it with the same file
changes nothing; a file with a new season name starts the next season.

Then import the roster. The first import must come from the command line, because nobody can
sign in until the roster exists; it creates the first planners. Mark at least one mentor as a
planner in the CSV.

```bash
docker compose exec -T app npx tsx scripts/import-roster.ts - < roster.csv          # preview
docker compose exec -T app npx tsx scripts/import-roster.ts - --apply < roster.csv  # apply
rm roster.csv
```

The CSV is read from standard input, so no copy is left inside the container.

After that, planners import updated rosters in the app (Planner → Roster import). Delete the
CSV from the server afterwards: it is real member data.

Check: `curl -s http://127.0.0.1:3000/healthz` returns `{"ok":true,"db":"up"}`. An uptime
monitor can watch the same URL through your proxy.

## Roster CSV

Header row, then one row per person:

```
name,email,kind,primary_subteam,secondary_subteams,lead_role,planner,meal_coordinator
Avery Example,avery.example@example.org,member,Fabrication,Drive Team,lead,,
Pat Mentor,pat.mentor@example.org,mentor,Robot Software,,lead mentor,yes,
Jo Parent,jo.parent@example.org,volunteer,,,,,yes
```

- `kind`: member, mentor or volunteer ("student" is also accepted and means member). Volunteers have no subteam.
- `secondary_subteams`: separated by `;`.
- `lead_role` (on the primary subteam): lead, assistant lead, lead mentor, or blank.
- `planner`, `meal_coordinator`: `yes` or blank. Only mentors can be planners.
- Subteam names must match the app's (Planner → Subteams).
- People missing from a new file are deactivated, never deleted: they can no longer sign in,
  and their upcoming signups are dropped. Re-adding them reactivates them.
- The import refuses a file with no planners, or one that removes the planner running it.
- A file that would deactivate a large part of the roster (more than 5 people and more than
  20%) is refused unless confirmed: a tick box in the app, `--allow-large` on the command
  line. Deactivating drops people's upcoming signups, and re-adding them does not bring
  those back, so check the preview first.
- Someone who becomes a volunteer also loses their upcoming signups. Someone moved to
  another subteam keeps theirs, under the new subteam.
- People are matched by email. If someone's email address changes, they are a new person to
  the app: the old entry is deactivated and its signups dropped.

## Updating

Set the new release in `.env` (`OTTERSCHEDULE_VERSION=1.2.3`), then:

```bash
cd /opt/otterschedule && git pull      # picks up changes to compose.yaml and the scripts
docker compose pull
docker compose up -d
docker image prune -f
```

Database migrations run automatically when the app starts. To go back, set the previous
version and run the same commands, but only if the release notes say its migrations allow it;
otherwise restore the backup taken before the update.

### Running your own build

To run code that has no published image (a fork, or a branch under test), build it on the
server and point `OTTERSCHEDULE_VERSION` at it:

```bash
docker build --build-arg VERSION=local -t ghcr.io/team1619/otterschedule:local .
OTTERSCHEDULE_VERSION=local docker compose up -d
```

## Backups

`scripts/backup.sh` writes `otterschedule-YYYY-MM-DD-HHMM.dump` (PostgreSQL custom format,
compressed, readable only by its owner) to `BACKUP_DIR` (default `/var/backups/otterschedule`)
and keeps 14 days. If the dump fails it prints `BACKUP FAILED`, exits with an error and
writes no file, so watch the log or cron's mail. Nightly at 2:30 am:

```
30 2 * * *  BACKUP_DIR=/var/backups/otterschedule /opt/otterschedule/scripts/backup.sh >> /var/log/otterschedule-backup.log 2>&1
```

Copy `BACKUP_DIR` off the server with your usual tool. The dumps contain member names and emails, drop reasons and the Slack webhook
URLs: keep them restricted.

## Restore

```bash
cd /opt/otterschedule
scripts/restore.sh /var/backups/otterschedule/otterschedule-2027-01-20-0230.dump
```

It asks you to type `RESTORE`, stops the app, replaces the database, and starts the app again.
Test a restore once before the season starts.

## Proxy, tunnel and the Host header

The app must see the public hostname: `Host: schedule.example.org` or `X-Forwarded-Host: schedule.example.org` (cloudflared and
most proxies pass it by default). Do not rewrite the Host header to localhost (for example
cloudflared's `httpHostHeader`). If it is rewritten, pages load but every button fails, and the log shows
`Invalid Server Actions request`. This is the app refusing form posts from an origin that
does not match the host, which is its protection against cross-site requests.

## Slack reminders

The app itself checks every 10 minutes (no cron needed) and posts to each subteam's channel
that has a webhook: at the season's reminder time (default 6 pm) a set number of days (default
three) before the signup deadline (how many have not signed up, no names), and at the same time
the day before each meeting day (that day's headcounts). Both are on Planner → Season settings. Each
reminder is recorded when sent, so restarts never repeat one.

## Logs

```bash
docker compose logs -f app
```

Slack failures are logged as `Slack: post failed` (without the webhook URL).

Personal calendar links (`/cal/<token>.ics`) are private: the address itself is the key. The
app does not log those requests. If you add request logging in front of the app (the tunnel,
a proxy), exclude `/cal/` or treat those logs as sensitive.
