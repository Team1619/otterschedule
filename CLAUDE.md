# OtterSchedule

Build-season shift scheduling for FRC teams: members and mentors sign up for shifts, leads and
planners see coverage, and the app warns when a shift falls below its mentor minimum. Started
by Team 1619 Up-A-Creek Robotics; MIT-licensed.

## Stack

- Next.js 16 (App Router, mostly server components) + React 19 + TypeScript
- PostgreSQL 18 through Prisma 7 (`prisma/schema.prisma`, client generated to `src/generated/`)
- Better Auth: Google sign-in, plus a dev-only "pick a fake user" login that the server
  refuses to start with in production (`src/lib/dev-login-guard.ts`)
- Tailwind CSS v4 with Material 3 tokens; components in `src/components/m3/` (see "Design")
- Vitest (unit and DB tests), Playwright (end-to-end)
- Docker Compose: `compose.dev.yaml` (dev stack, builds from source), `compose.yaml`
  (production, runs the published image `ghcr.io/team1619/otterschedule`). `.env.example`
  sets `COMPOSE_FILE=compose.dev.yaml`, so in a dev checkout plain `docker compose` is the dev stack

## Commands

```bash
docker compose up --build   # dev stack on http://localhost:3000 with the fake seed
npm run check               # typecheck + lint + unit tests
npm run test:db             # DB tests (needs `docker compose up db`)
npm run test:e2e            # Playwright against the running dev stack
```

CI (`.github/workflows/ci.yml`) runs all of these on every pull request; `release.yml` publishes
images to GHCR from `main` and `v*.*.*` tags. Actions are pinned to commit SHAs. See
`docs/releasing.md`.

## Docs

Docs for teams running the app live in the GitHub wiki (`git@github.com:Team1619/otterschedule.wiki.git`):
Features (screens), Configuration (env, Google sign-in, team, season file, roster CSV, Slack),
Deployment. Developer docs stay in `docs/`: `business-rules.md` (rules, roles and permissions,
privacy, the source of truth for behavior), `architecture.md`, `releasing.md`. Change the docs
along with the behavior: `docs/` in the same commit, and the wiki page when the change ships. README screenshots come from `npm run screenshots`
(dev stack running).

## Where things live

- `src/lib/rules/`: business rules as pure functions, each with unit tests
- `src/lib/permissions.ts`: who may see and do what; every page checks on the server
- `src/lib/signups/`, `src/lib/calendar/`, `src/lib/roster/`: signup service, season
  generator and calendar feeds, roster CSV import
- `src/lib/team.ts`, `src/lib/team-config.ts`: team identity (Planner → Team, env fallback)
- `src/lib/season-config.ts`: the season config file format; the Configuration wiki page documents it
- `config/examples/team-1619/`: the example team's season and team settings
- `prisma/seed-data.ts`: the fake example roster; it loads the example season
- `prisma/migrations/`: one squashed `init`, plus new migrations from here on. Hand-written
  CHECK constraints sit at the end of `init`; keep any new ones in migrations, as Prisma
  cannot express them.

## Design

- `PRODUCT.md` (users, purpose, principles) and `DESIGN.md` (the Material 3 system) are the
  design authority. Read them before UI work.
- Build screens from `src/components/m3/` (gallery: `/dev/components` in the dev stack). Colors
  come only from M3 roles (`bg-primary`, `text-on-surface-variant`, ...); never hard-code a hex.
  The scheme is generated per team from its brand color (`src/lib/theme/scheme.ts`).
- Screens open with `PageHeader`; empty lists use `EmptyState`; expandable sections use `Disclosure`
  (native `<details>`, which the tests open by its `<summary>`).
- Icons: add the name in `scripts/build-icons.ts` and run `npm run icons`.
- Every view of a shift shows its mentor state with `MentorSeats`.

## Rules

- **Wording: member, never "student".** Use Member and Mentor in screens, messages, docs,
  tests, seed data and code names. The roster CSV still *accepts* "student" as input and
  treats it as member, but nothing displays it.
- **Fake data only** in the repo, tests and on dev machines. Never commit real names, emails
  or rosters.
- **No secrets in git.** Commit `.env.example` files, never `.env`.
- **Privacy:** drop reasons, notes and emails are visible only to the roles the permissions
  module allows. Slack messages, push notifications and calendar feeds never carry reasons or notes; the Meals
  list and the parent feed never carry other people's names. Diets and allergies are seen only
  by the person, meal coordinators (a meal's day page), planners and admins, and never leave the app. Keep the
  existing tests that assert this, and add one when you add a view.
- **Safety rule:** the minimum-mentors-per-shift check is the one rule that matters most;
  other rules warn, they never block.
- **Tests:** every business rule gets unit tests; signup, drop and planner edit flows keep
  end-to-end coverage.
- **Commits:** no AI attribution lines in commits or PRs.

## Work in progress

The repo is being renamed and cleaned up for an open-source release. The phased plan is in
`internal/OTTERSCHEDULE-PLAN.md`. `internal/` is gitignored and exists only on the
maintainer's machine, along with the archived original requirements and design notes.
Done: Phase 1 (rename, license), Phase 2 (team settings, season config files), Phase 3
(Compose files), Phase 4 (CI and GHCR publishing), Phase 5 (Material 3 foundation), Phase 6
(every screen on M3), Phase 7 (docs). Coming up: Phase 8, the v0.1.0 release.

- Brand guidelines and logos are in `reference/` (gitignored, never commit it). Follow them for
  colors and logo use.
- The repo is `github.com/Team1619/otterschedule` (remote `origin`, default branch `main`);
  images go to `ghcr.io/team1619/otterschedule`. Every change goes through a pull request
  against `main`, never a direct push: branch from `origin/main`, push the branch, open the PR
  with `gh pr create`. Locally the `otterschedule` branch tracks `origin/main`. The local `main` branch and the `archive` remote are
  the original private history: never push either of them to `origin`, and never push to
  `archive`.
- Design ideas only: https://github.com/emilyastranova/rallly (a Rallly fork with a sheet-like
  signup grid). It is AGPL-3.0, so don't copy code from it, add it as a dependency, or clone
  it inside this repo.
