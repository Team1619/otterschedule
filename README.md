# OtterSchedule

Build-season shift scheduling for FRC teams. Members and mentors sign up for shifts by
subteam, leads see who is coming, planners see coverage at a glance, and the app flags any
shift with fewer than the minimum number of mentors.

> OtterSchedule is being prepared for its first public release. A full README (screenshots,
> configuration, deployment) is on the way. Until then, the essentials are below.

## Run it

On a server, with the published image (`ghcr.io/team1619/otterschedule`) and PostgreSQL:

```bash
cp .env.production.example .env    # fill it in: see DEPLOY.md
docker compose up -d
```

## Develop locally

```bash
cp .env.example .env               # once; it points docker compose at compose.dev.yaml
docker compose up --build
```

Then open http://localhost:3000. The app container applies migrations, seeds a fake example
roster (only when the database is empty), and starts the Next.js dev server. Use the **Dev
login** buttons to sign in as a member, member lead, mentor, planner or meal coordinator.

Start over with an empty database: `docker compose down -v && docker compose up --build`.
Without a `.env`, add `-f compose.dev.yaml` to each `docker compose` command.

## Checks

```bash
npm ci
npm run check             # typecheck + lint + unit tests
npm run test:db           # DB tests against the compose database (needs `docker compose up db`)
npm run test:e2e          # Playwright, against the running compose stack
```

## Deploying

See [DEPLOY.md](DEPLOY.md): `compose.yaml`, environment variables, first install, updates,
roster import, backups and restore.

## CI and releases

Every pull request runs the full test suite. Pushes to `main` and version tags publish images to
GHCR. See [docs/releasing.md](docs/releasing.md).

## Dev login safety

The "pick a fake user" login only exists when `DEV_LOGIN=true` and `NODE_ENV` is not
`production`. If `DEV_LOGIN=true` is set in production, the server exits at startup.

## License

[MIT](LICENSE) © 2026 Team 1619 Up-A-Creek Robotics
