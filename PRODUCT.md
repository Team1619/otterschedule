# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Members** (the team's high-school members) sign up for build-season shifts by
  subteam, mostly on their phones and often at the last minute; they drop or report
  running late when plans change.
- **Mentors** sign up the same way, also mostly on phones. Every shift needs a minimum
  number of them in the building.
- **Member leads and assistant leads** check who is coming for their subteam and who has not
  signed up.
- **Planners** (mentors with the planner flag) run the season: roster import, season dates
  and rules, shift templates, special dates, coverage, and edits to anyone's signups. They
  do this mostly on laptops.
- **Meal coordinators** (parent volunteers) read meal headcounts; they never sign up.

## Product Purpose

One place for build-season signups that answers four questions for every shift: who is
coming, which subteams and skills are covered, whether enough mentors are in the building,
and how many people to feed. It replaces the per-subteam spreadsheets and forms teams use,
which broke on late signups, edits that never reached planners, and no automatic coverage
check. Success: planners stop compiling schedules by hand, and no shift happens below the
mentor minimum without a planner knowing.

## Positioning

An open-source scheduler built by an FRC team for FRC teams. It enforces the
minimum-mentors safety rule and per-subteam coverage, things general poll and spreadsheet
tools do not do. Team 1619 Up-A-Creek Robotics' season is the reference setup
(`config/examples/team-1619/`).

## Operating Context

- A build season runs from signup opening (about December) through kickoff (January) to the
  last competition (April to May): several weekday evenings plus weekend shifts each week,
  with holidays, competitions and blackouts as special dates.
- Sign-in is with the team's Google Workspace accounts; people come from a roster CSV that
  planners import.
- Slack carries alerts and reminders (two-mentor alerts to planners, late drops and
  reminders to subteam channels). Calendar feeds put people's own shifts into their
  calendars.
- One instance serves one team, self-hosted with Docker Compose.

## Capabilities and Constraints

- Rules warn; they do not block. The one safety rule is the minimum mentors per shift.
  Weekly minimums, required weekdays and subteam caps are warnings.
- Privacy: drop reasons, notes and emails are visible only to the roles allowed to see
  them; calendar feeds and meal pages never carry names or reasons.
- Wording: the app says **member**, never "student" (except official outside names such as
  a school district's "non-student contact day").
- Team identity (number, name, brand color) and the season (dates, rules, subteams,
  templates) are configuration, not code.
- Fake data only in the repository and on development machines.

## Brand Commitments

- Product name: **OtterSchedule**. MIT-licensed, copyright Team 1619 Up-A-Creek Robotics.
- Each team's brand color seeds the interface colors, so an instance looks like its team's.
- Team 1619's brand guidelines and logos are in `reference/` (local only, never committed).
  Their primary color is Colorado Sky `#6F94E6`.
- No otter logo or icon exists yet; do not invent one as a brand mark.

## Evidence on Hand

- A working app with fake example data (40 members, 12 mentors, 2 planners, 1 meal
  coordinator) and the 2026–27 Team 1619 season.
- No screenshots, testimonials, usage numbers or other teams using it yet; do not fabricate
  any.

## Product Principles

1. Safety first: the mentor-minimum state is never hidden or ambiguous on any view of a shift.
2. Fast on a phone: signing up, dropping or reporting late takes a few taps on a small screen.
3. Warn, don't block: people can do what they need to; the app tells them what that breaks.
4. Least exposure: each role sees only what it needs, especially about members.
5. Configurable, not forked: another team runs it by changing settings, not code.

## Accessibility & Inclusion

WCAG 2.2 AA: contrast, keyboard operation, visible focus, target sizes (at least 24 px, and 44 px
or more for the main phone actions), and screen-reader labels. The users are mostly teenagers on
their own phones, in a range of browsers.
