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
| Weekly maximum | A member's or mentor's planned shifts in the week | More than `maxShiftsPerWeek` (7) for members, `mentorMaxShiftsPerWeek` (7) for mentors | Soft warning on the person's week; flagged on Workload, their season page and, for upcoming weeks, under Worth a check-in on My subteam and counted in Home's Needs attention |
| Long run | Days in a row on which a member or mentor has a shift | At least `longRunDays` (6) for members, `mentorLongRunDays` (6) for mentors | Warning on each week of Schedule it touches; flagged in the same places, until the run is over |
| Handoff | A subteam's members and mentors on a shift, against those on the subteam's shift before it (shifts with none of them are skipped) | Nobody is on both, and the two shifts do not overlap in time, so the groups never meet | Flagged on Coverage → Handoffs; upcoming ones listed on My subteam |
| Quiet weeks | Shifts on the week's calendar | Fewer than `minCalendarShiftsForWeeklyCheck` (5) | The weekly checks are skipped for that week |
| Subteam minimum | Members under the subteam on the shift | Below the subteam's `min` | Amber count on Coverage; listed under Member gaps. No Slack message |
| Subteam cap | Same count | At the subteam's `cap` | "At cap" on Schedule and a confirm before signing up; a planner is warned; Repeat weekly still adds the date and lists it |
| Lead present | Signups by the subteam's lead or assistant lead on a meeting day | Neither signed up for any shift that day | Listed under Days without the lead on Coverage, for the subteams the viewer can open on My subteam |
| Skill gap | Required skills held by people signed up | Nobody on the shift holds one | Listed on My subteam for subteams with required skills |
| Not signed up | A member's signups this season | None | Listed under Not signed up yet on My subteam, for every subteam they are on |
| Season signups | Each active member's and mentor's signups this season | None | Planner → People and signups counts who has signed up ("N of M", members and mentors apart) and lists the rest under Not signed up yet, linking to each person. The Planner page shows the count. Volunteers and people waiting for approval are left out |
| Drop after the deadline | Any drop from the day after `signupDeadline` | On drop | A reason is required; the subteam's channel gets a message, marked late within `lateDropWindowHours` (24) of the start. Stop repeating sends one message per subteam for its batch, marked late when its first shift is within the window |
| Planner override | A planner's edit newly breaks a rule, or makes one worse | On save | A dialog names each rule; saving anyway records the edit in the audit log with the planner's name |

The mentors' two limits and the members' long run are off at 0. A mentor going over shows only to
that mentor, planners and admins, like the rest of their workload.

Subteam targets count members only, never mentors. A subteam's leads, assistant leads and mentors
set, change and remove them on My subteam; planners can on Planner → Subteams too. They go up in order: minimum ≤ goal ≤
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
- Repeat weekly adds a weekly shift for the whole season, for oneself only through the
  signup deadline (planners any time). An admin can keep it **open after the deadline**
  (Admin → Signups, off by default); that changes nothing else about the deadline. Its run can be **undone**: the signups it added that
  are still planned and have not started are removed as if never made, with no drop recorded
  and no drop message. A signup dropped or signed up for again since stays. For oneself only
  through the deadline, even when Repeat weekly stays open after it (leaving a shift is then a
  drop, with a reason); planners any time. After the deadline a mentor's undo that leaves a
  shift below the mentor minimum still alerts planners.
- **Schedule** is one screen with three views. Week is where people sign up, change, drop and
  repeat weekly; Month and Season (one's own season map) are ways to find a week. Planners also
  have Edit on each shift there. An admin who cannot sign up sees the same shifts without the
  controls. None of the views shows who else is coming or a mentor flag: that is Coverage.
- People can also sign up **where they find a shift**, through the same service and rules:
  the button on a shift's page on Coverage (anyone who can sign up), on Coverage's week for
  shifts short of mentors and in Home's Needs attention (mentors). It signs up under the
  subteam Schedule would start on; the shift's page lets someone on two or more subteams pick.
  Already on the shift, the button is Change or drop, which opens Schedule at that shift.
  Coverage's **Needs mentors** filter shows only the open shifts short of mentors.
- A sign-up made this way can be **undone** from its snackbar for 10 minutes, by the person
  who made it and only while nothing else changed it: the signup goes back to how it was (gone,
  or dropped as before), with no drop recorded and no reason asked. After the deadline a
  mentor's undo that leaves a shift below the mentor minimum still alerts planners.
- **Stop repeating** drops every planned, upcoming signup the person has on the weekly shifts
  they pick, however each was added. It is open after the deadline too, when one reason
  (sick or conflict) covers the whole batch, each subteam's channel and leads get one
  message listing the dates, and planners get the usual alert for each shift left short of
  mentors. The preview warns about those shifts; it never blocks.

## Roles and permissions

Every page and server action checks permission on the server. Hiding a navigation item is
never the only protection.

A person holds several roles at once: a kind (member, mentor or volunteer), a lead role on a
subteam, and any of the planner, team lead, meal coordinator and admin flags. Each column below adds to
what the others allow.

| | Member | Member lead or assistant lead | Team lead (a member) | Mentor | Planner (always a mentor) | Meal coordinator | Volunteer | Admin (anyone) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Sign up, drop | yes | yes | yes | yes | yes | if member or mentor | no | if member or mentor |
| Schedule: see the shifts | yes | yes | yes | yes | yes | if member or mentor | no | yes |
| Coverage: counts and names | yes | yes | yes | yes | yes | if member or mentor | no | yes |
| Mentor flag and Mentor gaps | no | yes | yes | yes | yes | if mentor or lead | no | yes |
| Who dropped a shift | no | yes | yes | yes | yes | if mentor or lead | no | yes |
| Drop reasons and notes | no | no | no | yes | yes | if mentor | no | yes |
| My subteam | no | their subteams | every subteam, look only | their subteams | every subteam | no | no | every subteam |
| Workload and people's seasons | own only | members of their subteams | every member | every member | everyone | own only, if member or mentor | no | everyone |
| Meals: counts and providers | no | no | no | no | yes | yes | no | yes |
| A meal's day: who is eating, their diets and allergies | no | no | no | no | yes | yes | no | yes |
| Own diets and allergies (Settings) | yes | yes | yes | yes | yes | if member or mentor | no | if member or mentor |
| Anyone's diets and allergies (person page) | no | no | no | no | yes | no | no | yes |
| The allergy and diet lists (Meals → Diets and allergies) | no | no | no | no | yes | yes | no | yes |
| Emails | no | no | no | no | yes | no | no | yes |
| Planner screens and actions, Requests | no | no | no | no | yes | no | no | yes |
| Admin screens | no | no | no | no | no | no | no | yes |
| My calendar (personal feed) | yes | yes | yes | yes | yes | if member or mentor | no | if member or mentor |

- **Team leads** are members in a team-wide leadership role, whatever the team calls it
  (captain, president, ...). They see what a subteam's lead sees, for every subteam and every
  member. They only look: a subteam's calendar link, member targets and Star Chart import stay
  with that subteam's leads and mentors. Admins set the flag on Admin → People, or a roster
  import does through the optional `team_lead` column; without the column an import leaves it
  alone. Someone who becomes a mentor or volunteer loses it.
- **Other people's seasons** (Coverage → Workload, and a person's season page) show shifts,
  hours and the two warnings above: never reasons, notes, emails or dropped shifts. Member
  leads see the members on the subteams they lead, primary or secondary. Mentors and team leads
  see every member. Only planners and admins see another mentor's.
  Hours count overlapping shifts once.
- **Coverage → Handoffs** shows one subteam's members and mentors against a week's shifts and how
  many stay on from each shift to the next. It is for the same people as Workload: member leads for the
  subteams they lead, mentors and team leads for any. Names and shifts only;
  a mentor's name links to their season only for planners, admins and themself.
- **Coverage → By day** lists everyone coming on a day, once each, with their shifts. It shows
  the names the shifts' own pages show, so everyone who sees Coverage can open it.
- Planners are always mentors. The database refuses the planner flag on anyone else.
- **Admins see and do everything**: every page, everyone's reasons, notes and emails, every
  planner screen and action, and the Admin screens (team and logo, sign-in, notifications,
  admins). Admin is a separate flag any person can hold alongside their other roles, such as
  a mentor who is also a planner, or a parent volunteer who runs the server. Admins sign up
  for shifts only if they are a member or mentor.
- Nobody chooses admin for themselves. The first admins come from `ADMIN_EMAILS` on the
  server; after that, admins add and remove admins in the app (or through the roster CSV's
  `admin` column). Nobody can remove their own admin rights. If every admin account is lost,
  someone with access to the server runs `scripts/make-admin.ts` (see the wiki's Recovering
  admin access).

## Subteams and people

- Planners and admins add, rename and remove subteams on Planner → Subteams, and give any
  subteam member targets (which makes it a core subteam) or take them away. A renamed subteam
  needs its new name in the roster CSV.
- A subteam nobody ever used can be deleted. One that has been used is **archived** instead:
  everyone leaves it (someone whose primary it was gets their next subteam as primary),
  upcoming signups under it move to each person's primary subteam or are dropped for someone
  with no other subteam, its calendar feed stops, and it disappears from every picker, list,
  count, reminder and the roster CSV's names. Past signups stay as history. Restoring brings
  the subteam back, without its members.
- Admins manage everything about a person on Admin → People: shown and roster names,
  pronouns, email (a new one unlinks their sign-in and signs them out), picture, kind,
  planner, team lead, meal coordinator and admin flags, subteams and lead roles, deactivating and
  reactivating, signing them out everywhere and their calendar link. Upcoming signups under a
  subteam they are removed from move to their primary one. Admins cannot remove their own
  admin rights or deactivate themselves. The next roster CSV import sets the roster fields
  again.
- Admins can also delete someone for good (an account that should never have been there,
  such as a service account that signed in by mistake): the person, their sign-in account
  and sessions, picture, subteams, push devices and calendar link go. Only someone with no
  shift history can be deleted: no signups of their own in any state, and none they made for
  others. Nobody deletes themselves, nor an admin named in `ADMIN_EMAILS`. Everyone else is
  deactivated instead, which keeps the history. The audit records the deletion with their
  name and kind, never their email. If they sign in again with a team email, they are added
  as someone new (waiting for approval unless joining is open), so deactivating is how to
  keep someone out.

## Joining and asking for a role

- Anyone with a verified email on the team's domain can sign in. Someone not on the roster
  joins **waiting for approval**: they see only onboarding and a waiting screen, appear in
  nothing else (lists, counts, reminders), and planners get a Slack note.
- Two exceptions skip the wait. People named in `ADMIN_EMAILS` never wait (so the first
  admin on a new install gets straight in). And an admin can turn on **open joining**
  (Admin → Sign-in): then anyone who signs in with a verified team email gets in as a
  member, and turning it on lets in everyone already waiting. Kinds and lead roles they ask
  for stay requests either way, so nobody becomes a mentor without a planner's approval.
- On first sign-in everyone **onboards**: name, pronouns, picture, member, mentor or
  volunteer, subteams, and a lead role on their primary subteam.
- Kind and lead role are **requests**. A planner or admin approves them on Planner → Requests:
  letting a new person in (as the kind they choose, with or without the lead role asked for),
  turning them away (they can no longer sign in), or approving or declining a team member's
  change. Until then nothing changes: a mentor request never counts toward the mentor
  minimum or shows anyone's reasons. Approve a mentor only after FIRST screening; the approval
  is recorded with the planner's name.
- A lead role must fit the kind: lead or assistant lead for members, lead mentor for mentors,
  none for volunteers. Nobody can ask to be a planner, team lead, meal coordinator or admin.
- Later, people ask for another kind or lead role from Settings, and can withdraw the request.
- On the roster means approved: a roster import lets in anyone waiting who is in the file, and
  never deactivates someone waiting who is not.

## Settings

Everyone signed in has Settings, from the account menu, and changes only their own:

- A preferred name, shown everywhere in the app. The roster name stays the official one:
  imports keep updating it, planners see it, and it never replaces the preferred name. Blank
  goes back to the roster name.
- Pronouns and a picture (PNG, JPEG or WebP, up to 10 MB). With JavaScript on, the person
  crops and straightens it first and the browser uploads a 512 px square; either way the
  server stores it as a WebP at most 512 px across.
- Members and mentors: their primary and secondary subteams. From then on roster imports
  leave their subteams alone, until a planner hands them back to the roster. Nobody leaves a
  subteam they lead; lead roles stay with planners. Upcoming signups under a subteam they
  leave move to their new primary subteam.
- Their role: a request for another kind or lead role (above).
- Notifications (planners, admins and leads): push notifications on each browser or phone
  where they turn them on. Planners and admins choose among people waiting to join, role
  requests and shifts short of mentors; leads get drops on subteams they lead. The events are
  the same as the Slack alerts (after the signup deadline, for drops and mentor gaps). Nobody
  is notified about their own action. Members without a lead role get none.

## Signing in

- No passwords. People sign in with a provider an admin has set up (Google, or any OpenID
  Connect provider), or one from the server's environment.
- Whatever the provider, the account's email must be verified and on one of the team's email
  domains (`ROSTER_EMAIL_DOMAIN`, one or several separated by commas). Anyone else is turned
  away. A person who was deactivated or turned
  away stays out.
- A provider that never says an address is verified (Microsoft Entra ID, for one) can be
  trusted by an admin; the domain check still applies.
- A person deactivated on the roster loses access on their next request.

## Privacy

Most users of an FRC team's app are minors. OtterSchedule keeps the least data that works:

- **Stored per person:** the roster name and, if they choose one, a preferred name; team
  email; kind; subteams and roles; planner, meal coordinator and admin flags; signups; skill
  sign-offs from the skills import; the private calendar token; for mentors, who approved
  them. Optional, set by the person: pronouns and a picture. Optional for members and mentors:
  diets and food allergies, picked from the team's lists, and a short note, for meals. No phone
  numbers, birth dates or addresses.
- **Drop reasons and notes:** mentors and planners only.
- **Emails:** planners only.
- **Slack messages and push notifications:** say who dropped and which shift, never a
  reason, note or email. The signup reminder gives counts, never names. Push notifications
  go only to people allowed to see what they name (planners, admins, the subteam's leads).
- **Meals:** the Meals list is counts only; it never loads the names of people signed up.
  "Provided by" is free text a meal coordinator or planner types for each meal (a family, a
  restaurant), never linked to anyone on the roster, and shown only on the Meals pages.
- **Allergy and diet lists:** the team's own, managed by meal coordinators and planners on
  Meals → Diets and allergies. They start with the nine major allergens (peanuts, tree nuts,
  milk, eggs, wheat, soy, sesame, fish, shellfish) and five diets (vegetarian, vegan,
  gluten-free, halal, kosher). A name is unique across both lists, ignoring letter case and a
  final "s". Renaming keeps everyone's picks; removing one takes it off everyone who picked
  it, after a confirmation that says how many people that is.
- **Diets and allergies:** set by the person in Settings, by a planner on the person's page, or
  by the roster import's optional `allergies`, `diets` and `food_note` columns. Once the person
  or a planner sets them in the app, imports leave them alone. Seen only by the person, meal
  coordinators, planners and admins: a meal's day page lists who is eating, by name, with
  what they need. Never in feeds, Slack, push notifications, exports or the audit log (which
  records only that they changed).
- **Calendar feeds:** a personal feed (My calendar, for members and mentors; a member may share
  it with parents) carries only that person's own shift times and subteam. The subteam feed
  lists names, never reasons or emails. Feed requests are not logged. Both pages offer Add to
  Google Calendar and a `webcal://` link besides the link to copy; those only open the
  person's own calendar app or Google Calendar with the same feed address.
- **Pictures:** copied from the sign-in provider (Google, or an OpenID Connect
  `picture`) when the person has none, or uploaded by them. The provider's address is kept
  only until the copy succeeds or fails for good; a timeout or server error tries again at
  the next sign-in. The server logs why a picture was skipped, never the address or who.
  Every picture, uploaded or copied, is decoded and saved again on the server, so EXIF data
  (camera, GPS location) is never stored. Shown only to signed-in people; never in calendar feeds, Slack, exports or the meals
  page. Removing a picture stops the import for good; a planner can remove anyone's.
- **Pronouns:** shown next to the person's name to signed-in people only; never in feeds,
  Slack or exports.
- **Development:** fake data only, on laptops, in tests and in the repository.

Each of these has a test, and a new view of people's data needs one too.
