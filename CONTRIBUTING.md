# Contributing to OtterSchedule

Thanks for helping. OtterSchedule is built by and for FRC teams, and contributions from other
teams are welcome: bug reports, fixes, docs, and features that would help more than one team.

## Before you start

- **Bugs:** open an issue with the steps to reproduce it. Never paste real names, emails or
  rosters; describe the people involved ("a member on two subteams").
- **Features:** open an issue first to talk it through, especially anything that changes a
  business rule or who can see what. [docs/business-rules.md](docs/business-rules.md) says
  how the app behaves today.
- **Security problems:** do not open an issue. See [SECURITY.md](SECURITY.md).

## Set up

You need Docker with the Compose plugin and Node.js 22 or later.

```bash
git clone https://github.com/Team1619/otterschedule.git && cd otterschedule
cp .env.example .env
npm ci
docker compose up --build
```

Open http://localhost:3000 and use the **Dev login** buttons to sign in as a fake member,
member lead, mentor, planner or meal coordinator. The dev database is seeded with a fake
roster and the example season. Start over with `docker compose down -v`.

The component gallery is at http://localhost:3000/dev/components.

## Checks

Run these before opening a pull request. CI runs the same.

```bash
npm run check       # typecheck, lint, unit tests
npm run test:db     # database tests (needs the dev stack's database)
npm run test:e2e    # Playwright, against the running dev stack
```

## Rules for changes

- **Business rules** are pure functions in `src/lib/rules/`, each with unit tests. A new rule
  gets tests; a changed rule gets its tests changed first.
- **The mentor minimum is the one safety rule.** Every other rule warns and never blocks.
- **Permissions:** every page and server action checks `src/lib/permissions.ts` on the
  server. Hiding a link is not protection.
- **Privacy:** drop reasons, notes and emails are visible only to the roles allowed today.
  Calendar feeds, Slack messages and the Meals page never carry reasons or notes. A new view of
  people's data needs a test that shows what it hides.
- **Wording:** say **member** and **mentor**, never "student", in screens, messages, docs,
  tests, seed data and code. The roster CSV still accepts "student" as input.
- **Fake data only** in code, tests, screenshots and issues.
- **UI:** build screens from `src/components/m3/` and read [DESIGN.md](DESIGN.md) and
  [PRODUCT.md](PRODUCT.md) first. Colors come from Material 3 roles, never a hex value. New
  icons go in `scripts/build-icons.ts`, then `npm run icons`. Check the screen at 390 px wide
  and in dark mode.
- **Database changes** go in a new Prisma migration (`npm run db:migrate`). CHECK constraints
  are written by hand in the migration.
- **Flows:** signup, drop and planner edits keep end-to-end tests in `e2e/`.
- **Docs:** a change people will notice updates `docs/` (rules, architecture) in the same pull
  request, and the matching [wiki](https://github.com/Team1619/otterschedule/wiki) page when
  it ships. If it changes a screen shown in the README, run `npm run screenshots` with the dev
  stack up. The README shows Team 1619's logo: maintainers pass the logo files with
  `SCREENSHOT_LOGO=… SCREENSHOT_LOGO_DARK=… npm run screenshots`. The script puts them in the
  dev database only for the capture; logo files are never committed.

## Pull requests

- One change per pull request, with a description of what it changes for people using the
  app and how you tested it. Screenshots help for UI changes.
- Keep commits focused; the message says what changed and why.
- By contributing you agree that your work is released under the [MIT License](LICENSE).
