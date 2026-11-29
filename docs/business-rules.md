# Business rules

The rules OtterSchedule checks, who sees what, and what it keeps private. The code for each
rule is a pure function in `src/lib/rules/` with unit tests; permissions are in
`src/lib/permissions.ts`. The thresholds are season settings (see
[Configuration](https://github.com/Team1619/otterschedule/wiki/Configuration#rules-and-their-defaults)); the defaults are given here.

## One safety rule, the rest warn

The **minimum mentors per shift** (default 2) is the only safety rule: FRC teams need adult
supervision in the shop. Every other rule is a team expectation. Rules warn; none of them
blocks a signup, a drop or a planner's edit.

## What counts

- A signup counts when it is planned (not dropped) and its person is active on the roster.
  Deactivated people never count, in any rule.
- Only open shifts count. Cancelled shifts are never flagged, and their signups count again
  if the shift reopens.
- A mentor counts once per shift, whichever subteam they signed up under. Volunteers never
  count as mentors.
- Weeks run Monday to Sunday in the season's time zone.

## Rules and alerts

| Rule | Check | Fires when | What happens |
| --- | --- | --- | --- |
| Mentors present | Mentors signed up for the shift, any subteam | Fewer than `minMentorsPerShift` (2) | Flag and mentor seats on Coverage and the shift's roster; listed under Mentor gaps. After the signup deadline, any mentor drop that leaves the shift below the minimum alerts the planners' Slack channel, as does an in-app roster import that leaves upcoming shifts short. A mentor is warned before such a drop |
| Weekly minimum | A member's planned shifts in the week | Fewer than `minShiftsPerWeek` (3), or `leadMinShiftsPerWeek` (4) for leads and assistant leads | Warning on the member's week; listed on their primary subteam's My subteam |
| Required weekday | A member's shifts on `requiredWeekdays` (Tue, Thu) | None that week | Same as the weekly minimum. Skipped in weeks whose calendar has no shift on those days |
| Weekly maximum | A member's planned shifts in the week | More than `maxShiftsPerWeek` (7) | Soft warning |
| Quiet weeks | Shifts on the week's calendar | Fewer than `minCalendarShiftsForWeeklyCheck` (5) | The three weekly checks are skipped for that week |
| Subteam minimum | Members under the subteam on the shift | Below the subteam's `min` | Amber count on Coverage; listed under Member gaps. No Slack message |
| Subteam cap | Same count | At the subteam's `cap` | "At cap" on Sign up and a confirm before signing up; a planner is warned; Repeat weekly still adds the date and lists it |
| Lead present | Signups by the subteam's lead or assistant lead on a meeting day | Neither signed up for any shift that day | Listed under Days without the lead on Coverage, for the subteams the viewer can open on My subteam |
| Skill gap | Required skills held by people signed up | Nobody on the shift holds one | Listed on My subteam for subteams with required skills |
| Not signed up | A member's signups this season | None | Listed under Not signed up yet on My subteam, for every subteam they are on |
| Drop after the deadline | Any drop from the day after `signupDeadline` | On drop | A reason is required; the subteam's channel gets a message, marked late within `lateDropWindowHours` (24) of the start |
| Planner override | A planner's edit newly breaks a rule, or makes one worse | On save | A dialog names each rule; saving anyway records the edit in the audit log with the planner's name |

Subteam targets count members only, never mentors. They go up in order: minimum ≤ goal ≤
optimal ≤ cap. A subteam with no targets has no minimum, cap or color.

## Signups

- One signup per person per shift, under one of the person's own subteams.
- No signups on cancelled shifts or shifts that have started.
- Volunteers and inactive people cannot sign up.
- People change only their own signups; the server takes the person from the session, never
  from the form. Planners can change anyone's, and every planner edit is recorded with their
  name.
- Through the signup deadline, dropping needs no reason and notifies nobody. From the day
  after, a reason (sick or conflict) is required, and a note of up to 200 characters is
  optional. Running late is not a drop: the person keeps the shift.
- After the deadline people can still add and change shifts until each shift starts. The
  deadline drives the chase lists, the reminder and the reasons.

## Roles and permissions

Every page and server action checks permission on the server. Hiding a navigation item is
never the only protection.

| | Member | Member lead or assistant lead | Mentor | Planner (always a mentor) | Meal coordinator | Volunteer |
| --- | --- | --- | --- | --- | --- | --- |
| Sign up, drop, calendar | yes | yes | yes | yes | if member or mentor | no |
| Coverage: counts and names | yes | yes | yes | yes | if member or mentor | no |
| Mentor flag and Mentor gaps | no | yes | yes | yes | if mentor or lead | no |
| Who dropped a shift | no | yes | yes | yes | if mentor or lead | no |
| Drop reasons and notes | no | no | yes | yes | if mentor | no |
| My subteam | no | their subteams | their subteams | every subteam | no | no |
| Meals | no | no | no | yes | yes | no |
| Emails | no | no | no | yes | no | no |
| Planner screens | no | no | no | yes | no | no |
| Admin screens | if admin | if admin | if admin | if admin | if admin | if admin |
| Parent calendar link | yes | yes | no | no | if member | no |

- Planners are always mentors. The database refuses the planner flag on anyone else,
  because planners see everyone's reasons and emails.
- Lead rights never come from a planner flag or the other way round: they are separate.
- **Admin** is a separate flag that any kind of person can hold, such as a parent volunteer
  who runs the server. Admins manage the app itself: Team (name, number, brand color),
  Notifications (the planners' Slack webhook, reminders on or off) and who else is an admin.
  It grants no access to people's data: an admin sees reasons, notes, emails and signups only
  if their other roles allow it, and the Admins screen shows names only.
- The first admins come from `ADMIN_EMAILS` on the server, which the app cannot change. After
  that, admins grant and remove the role in the app or through the roster CSV's optional
  `admin` column. Nobody can remove their own admin rights.

## Settings

Everyone signed in has Settings, from the account menu, and changes only their own:

- A preferred name, shown everywhere in the app. The roster name stays the official one:
  imports keep updating it, planners see it, and it never replaces the preferred name. Blank
  goes back to the roster name.
- Pronouns and a picture (PNG, JPEG or WebP, 1 MB at most).
- Members and mentors: their primary and secondary subteams. From then on roster imports
  leave their subteams alone, until a planner hands them back to the roster. Nobody leaves a
  subteam they lead; lead roles stay with planners. Upcoming signups under a subteam they
  leave move to their new primary subteam.

## Signing in

- No passwords. People sign in with a provider an admin has set up (Google, or any OpenID
  Connect provider), or Google from the server's environment.
- Whatever the provider, the account's email must be verified and on the team's email domain
  (`ROSTER_EMAIL_DOMAIN`), and belong to a person who is active on the roster. Anyone else is
  turned away with a message to ask a planner.
- A provider that never says an address is verified (Microsoft Entra ID, for one) can be
  trusted by an admin; the domain and roster checks still apply.
- A person deactivated on the roster loses access on their next request.

## Privacy

Most users of an FRC team's app are minors. OtterSchedule keeps the least data that works:

- **Stored per person:** the roster name and, if they choose one, a preferred name; team
  email; kind; subteams and roles; planner, meal coordinator and admin flags; signups; skill
  sign-offs from the skills import; the private calendar token; for mentors, who approved
  them. Optional, set by the person: pronouns and a picture. No phone numbers, birth dates, addresses, diets or
  allergies.
- **Drop reasons and notes:** mentors and planners only.
- **Emails:** planners only.
- **Slack messages:** say who dropped and which shift, never a reason, note or email. The
  signup reminder gives counts, never names.
- **Meals:** counts only; the page never loads the names of people signed up. "Provided by" is
  free text a meal coordinator or planner types for each meal (a family, a restaurant), never
  linked to anyone on the roster, and shown only on the Meals page.
- **Calendar feeds:** the parent feed carries only that member's shift times and subteam. The
  subteam feed lists names, never reasons or emails. Feed requests are not logged.
- **Pictures:** copied once from the sign-in provider (Google, or an OpenID Connect
  `picture`) when the person has none, or uploaded by them; the provider's address is not
  kept. Shown only to signed-in people; never in calendar feeds, Slack, exports or the meals
  page. Removing a picture stops the import for good; a planner can remove anyone's.
- **Pronouns:** shown next to the person's name to signed-in people only; never in feeds,
  Slack or exports.
- **Development:** fake data only, on laptops, in tests and in the repository.

Each of these has a test, and a new view of people's data needs one too.
