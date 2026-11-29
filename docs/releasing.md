# CI and releases

## Workflows

| Workflow | Runs on | What it does |
| --- | --- | --- |
| `ci.yml` | every pull request (and manually) | **Typecheck, lint, unit tests**; **Database and end-to-end tests** (starts `compose.dev.yaml`, runs `test:db`, then Playwright with its own Chromium, and uploads the report if anything fails); **Production image builds** (amd64, not pushed) |
| `release.yml` | pushes to `main`, tags `v*.*.*` | runs all of `ci.yml` first, then builds `linux/amd64` and `linux/arm64` images with provenance and an SBOM and pushes them to GHCR. A tag also creates a GitHub Release |
| Dependabot | weekly, Mondays | grouped updates for npm, GitHub Actions, the Node base image and Postgres minor versions |

Actions are pinned to full commit SHAs (with the version in a comment); Dependabot keeps
them current.

## Image tags

Images are published as `ghcr.io/<owner>/otterschedule` (`ghcr.io/team1619/otterschedule`
for the main repository; a fork publishes under its own owner).

| Event | Tags |
| --- | --- |
| Push to `main` | `edge`, `sha-<short commit>` |
| Tag `v1.2.3` | `1.2.3`, `1.2`, `1`, `latest`, `sha-<short commit>` |
| Tag `v1.2.3-rc.1` | `1.2.3-rc.1`, `sha-<short commit>` (no `latest`, no `1.2`/`1`) |

Servers should pin an exact version (`OTTERSCHEDULE_VERSION=1.2.3`). `edge` is for testing
what is on `main`.

## Making a release

1. Pick the version: [semver](https://semver.org). Bump the major version for changes that
   need action from server admins (new required settings, breaking config changes).
2. On a branch, set it in `package.json` and `package-lock.json`, and open a pull request:

   ```bash
   npm version 1.2.3 --no-git-tag-version
   ```

3. Merge it once CI passes, then tag the merge commit on `main` and push the tag:

   ```bash
   git switch main && git pull
   git tag -a v1.2.3 -m "OtterSchedule 1.2.3"
   git push origin v1.2.3
   ```

4. The release workflow checks that the tag matches `package.json`, reruns CI, publishes the
   image and creates the GitHub Release with generated notes and the `docker pull` line.
   Edit the release notes to call out anything a server admin must do (new `.env` settings,
   migrations that cannot be rolled back).
5. Update servers: set `OTTERSCHEDULE_VERSION` in `.env`, then
   `docker compose pull && docker compose up -d` (see [Deployment](https://github.com/Team1619/otterschedule/wiki/Deployment)).

A release candidate works the same way with a tag such as `v1.2.3-rc.1` (and that version in
`package.json`). It becomes a pre-release and never moves `latest`.

## One-time repository setup

Do these once, when the repository is created on GitHub:

1. **Actions permissions** (Settings → Actions → General): leave workflow permissions at
   "Read repository contents and packages permissions". The workflows ask for more
   (`packages: write`, `contents: write`) only in the jobs that need it.
2. **Protect `main`** (Settings → Rules → Rulesets, or Branches): require a pull request, and
   require these status checks to pass: `Typecheck, lint, unit tests`,
   `Database and end-to-end tests`, `Production image builds`. Block force pushes.
3. **Make the image public** after the first push to `main` publishes it: the package page
   (organization → Packages → otterschedule → Package settings) → Change visibility →
   Public. An organization may first need public packages allowed in its settings
   (Packages → Package creation). The image's `org.opencontainers.image.source` label links
   the package to the repository.
4. **Dependabot** (Settings → Code security): turn on Dependabot alerts and security updates.
   Version updates come from `.github/dependabot.yml` without further setup.

## Notes

- The arm64 image is built under QEMU emulation, which is slower than amd64. If release
  builds get too slow, split the build across native `ubuntu-24.04-arm` runners and merge the
  two images into one manifest.
- CI uses Playwright's bundled Chromium; local runs use the installed Google Chrome. See
  `playwright.config.ts`.
