# OtterSchedule

[![CI](https://github.com/Team1619/otterschedule/actions/workflows/ci.yml/badge.svg)](https://github.com/Team1619/otterschedule/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Team1619/otterschedule?sort=semver)](https://github.com/Team1619/otterschedule/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Build-season shift scheduling for FIRST Robotics Competition teams. Members and mentors sign
up for the shifts they will come to, leads see who is coming and who still needs to sign up,
planners run the season, and the app flags every shift that has too few mentors in the
building.

OtterSchedule was started by [Team 1619 Up-A-Creek Robotics](https://www.team1619.org) to
replace a signup spreadsheet that broke every season. Any team can run its own.

<p>
  <img src="docs/images/signup-phone-light.png" alt="Schedule on a phone: a week of shifts, two of them signed up under the member's subteam, with Drop and More buttons" width="260">
  <img src="docs/images/signup-phone-dark.png" alt="The same week in dark mode" width="260">
  <img src="docs/images/season-map-phone-light.png" alt="The season map: one row per week from kickoff, the member's shifts filled in, competitions as labeled bands" width="260">
</p>

<img src="docs/images/coverage-desktop-light.png" alt="Coverage on a laptop: each shift with its mentor seats, member counts per subteam, and lists of mentor and member gaps" width="800">

## Features

- **Sign up by the week** on Schedule, from a phone, under your own subteam. **Repeat weekly**
  fills the whole season in a few minutes; adjust single dates after. Month and Season views
  show when you are coming at a glance.
- **Mentor minimum**: every shift shows its mentor seats, and any shift short of mentors is
  flagged on Coverage and listed under Mentor gaps. After the signup deadline, a drop that
  leaves a shift short alerts the planners in Slack.
- **Weekly checks** for members: minimum and maximum shifts a week, and a required weekday
  such as Tuesday or Thursday. **Burnout warnings** for members and mentors: too many shifts in
  a week or days in a row. They warn; they never block.
- **Subteam targets**: a minimum, goal, optimal number and cap of members per shift.
- **Drops** need no reason before the signup deadline. After it, a reason is required and the
  subteam's leads hear about it.
- **For leads**: who has not signed up yet, who is under the weekly minimum, days without the
  lead, skill gaps, a CSV export and a subteam calendar feed. Everyone coming on a day, and
  where nobody carries a subteam's work over from one shift to the next.
- **For planners**: a season calendar generated from shift templates and special dates
  (holidays, competitions, full days), previewed before it changes; edit anyone's signups,
  with a warning for every rule an edit breaks; roster import from a CSV.
- **Meals**: headcounts per meal for the meal coordinator, and for each day who is eating with their diets and allergies.
- **Calendar feeds**: a private link a member gives their parents, and a feed per subteam.
- **Private by default**: drop reasons and emails are shown only to the roles that need them,
  and nothing extra is stored about anyone.
- **Your team's look**: the whole Material 3 color scheme is generated from your brand
  color, in light and dark, and checked against WCAG 2.2 AA; your logo goes on the sign-in
  page and at the top of every page.
- **Sign in your way**: Google or any OpenID Connect provider, with the buttons set up by an
  admin. No passwords. Anyone with a team email can sign in; newcomers set themselves up
  (name, pronouns, picture, role, subteams) and a planner lets them in.

More on the [Features](https://github.com/Team1619/otterschedule/wiki/Features) wiki page.

## Run it

You need a Linux server with Docker and the Compose plugin, team email accounts on one
domain (Google Workspace, or any provider that supports OpenID Connect, such as Microsoft
Entra ID), and a reverse proxy or tunnel for HTTPS.

```bash
git clone https://github.com/Team1619/otterschedule.git /opt/otterschedule && cd /opt/otterschedule
cp .env.production.example .env    # fill it in
docker compose up -d
```

Then load your season and import your roster:

```bash
docker compose exec -T app npx tsx scripts/setup-season.ts - < season.json
docker compose exec -T app npx tsx scripts/import-roster.ts - --apply < roster.csv
```

Put your own email in `ADMIN_EMAILS` to open Admin, where you set up sign-in, the team's
name, color and logo, and Slack. The full guide covers the proxy, backups and updates:
the [Deployment](https://github.com/Team1619/otterschedule/wiki/Deployment) wiki page.

## Configuration

| Setting | Where |
| --- | --- |
| Secrets, sign-in domain, the first admins | `.env` |
| Sign-in providers and their buttons; team name, number, color and logo; Slack; admins | Admin in the app (some starting values from `.env`) |
| Season dates, rules, subteams, shift templates, special dates | a season config file, then the Planner screens |
| People, subteams and roles | the roster CSV |

The main variables:

| Variable | Notes |
| --- | --- |
| `OTTERSCHEDULE_VERSION` | Release to run, e.g. `0.1.0` |
| `POSTGRES_PASSWORD` | `openssl rand -hex 32` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | Your public address |
| `ADMIN_EMAILS` | The first admins (comma-separated) |
| `ROSTER_EMAIL_DOMAIN` | Your team's email domain |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional: Google sign-in without using Admin → Sign-in |
| `SLACK_WEBHOOK_PLANNERS` | Optional planners' channel |
| `TEAM_NUMBER`, `TEAM_NAME`, `TEAM_COLOR` | Optional starting team settings |

Every setting, the season file format and the roster CSV:
the [Configuration](https://github.com/Team1619/otterschedule/wiki/Configuration) wiki page.

## Develop

You need Docker with Compose and Node.js 22 or later.

```bash
cp .env.example .env      # once; it points docker compose at compose.dev.yaml
npm ci
docker compose up --build
```

Open http://localhost:3000 and use the **Dev login** buttons to sign in as a fake member,
member lead, mentor, planner or meal coordinator. The database is seeded with a fake roster
and an example season. `docker compose down -v` starts over.

```bash
npm run check       # typecheck, lint, unit tests
npm run test:db     # database tests
npm run test:e2e    # Playwright and accessibility checks, against the running stack
```

The dev login exists only when `DEV_LOGIN=true` outside production; the server refuses to
start with it in production. The dev stack also runs on its own clock, starting December 1,
2026, so the example season is always ahead; see
[the dev clock](docs/architecture.md#the-dev-clock) to change that.

## Docs

For teams running OtterSchedule, in the [wiki](https://github.com/Team1619/otterschedule/wiki/):

- [Features](https://github.com/Team1619/otterschedule/wiki/Features): what each screen does
- [Configuration](https://github.com/Team1619/otterschedule/wiki/Configuration): environment, admins, sign-in providers, team and logo, season file, roster CSV, Slack
- [Deployment](https://github.com/Team1619/otterschedule/wiki/Deployment): install, proxy, backups, restore, updates

For developers, in this repository:

- [Business rules](docs/business-rules.md): the rules, who sees what, and privacy
- [Architecture](docs/architecture.md): stack, data model, season generator
- [Releasing](docs/releasing.md): CI, images and versions
- [DESIGN.md](DESIGN.md) and [PRODUCT.md](PRODUCT.md): the design system and who it is for

## Contributing

Bug reports, fixes and ideas from other teams are welcome. Read
[CONTRIBUTING.md](CONTRIBUTING.md) first, and report security problems privately as
described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Team 1619 Up-A-Creek Robotics. Third-party notices are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
