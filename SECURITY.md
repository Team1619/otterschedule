# Security

OtterSchedule holds names, team emails and schedules of people who are mostly minors, so we
take reports seriously.

## Reporting a vulnerability

Report it privately through GitHub: on the repository's **Security** tab, choose **Report a
vulnerability**. Please do not open a public issue, pull request or discussion.

Include what you found, how to reproduce it, and what someone could do with it. Use fake
data only; never send real member information.

We aim to reply within a week and to keep you updated until it is fixed. Once a fix is
released we credit you in the release notes, unless you would rather we did not.

## Supported versions

Security fixes go into the latest release. Run a current version: see
[docs/deployment.md](docs/deployment.md#updating).

## What is in scope

- Anything that lets someone see data their role should not: drop reasons, notes, emails,
  other people's calendar feeds.
- Signing in without being on the roster, or acting as someone else.
- The dev login being reachable in a production build.
- Cross-site request forgery, injection, or stored cross-site scripting.

Issues in a server's own setup (an exposed database port, a proxy that logs calendar links)
are out of scope, though we are glad to improve the deployment guide.
