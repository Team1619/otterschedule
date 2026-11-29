# Features

OtterSchedule replaces the build-season signup spreadsheet. Members and mentors sign up for
the shifts they will come to, leads see who is coming and who is missing, planners run the
season, and everyone with a lead role sees at once when a shift has too few mentors.

Who can open what is in [business-rules.md](business-rules.md#roles-and-permissions).

## People and roles

Everyone on the roster is a **member**, a **mentor** or a **volunteer**. Members and mentors
sign up for shifts. Volunteers, such as a parent who coordinates meals, never do and never
count as mentors. On top of that, a person can be:

- on one primary subteam and any number of secondary ones;
- a subteam's **lead** or **assistant lead** (members) or **lead mentor** (mentors);
- a **planner** (mentors only), who runs the season and can edit anyone's signups;
- a **meal coordinator**, who sees meal headcounts.

People come from a roster CSV that planners import. Nobody registers, and there are no
passwords: people sign in with their team Google account, and only active roster members get
in.

## Season calendar

A season has a start, an end, a kickoff, a signup deadline, a time zone and a set of rules.
Its shifts come from **shift templates** (for example "Weekday evening, Mon Tue Thu Fri,
6–9 pm") and **special dates**:

- **No meeting:** no shifts on those days (competitions, travel, holidays).
- **Full day:** the Saturday shifts instead of that day's own (school holidays, spring
  break), with a switch for whether meals are served.
- **Exception:** a one-off shift, such as a small group meeting during a competition week.

Changing templates or special dates does nothing to the calendar until a planner opens
Calendar changes, reviews what would change (including every shift people have signed up
for), and applies it. Shifts that have started never change. A planner can also edit,
cancel, reopen or reset one shift on its own.

## Sign up

One week at a time, on a phone or a laptop.

- Each day lists its shifts with times and meals. Days with no shifts because of a
  competition say so by name.
- **Sign up** takes one tap. Someone on two or more subteams picks which one the signup is
  under; one signup per shift.
- Each shift shows a plain count: members see how many from their subteam are signed up,
  mentors see their subteam's mentors and the team's.
- **At cap:** when a subteam already has its maximum of members on a shift, its members see
  "At cap" and are asked to confirm before signing up anyway.
- **Drop** a shift. Through the signup deadline it is a draft: no reason, nobody notified.
  After the deadline a reason is required (sick or conflict, with an optional note) and the
  subteam's leads hear about it in Slack.
- **Running late** keeps the shift and adds an optional note. **Change subteam** moves a
  signup to another of the person's subteams and never needs a reason.
- A mentor whose drop would leave a shift short of mentors is warned before confirming.
- The week summary warns members who are under the weekly minimum, over the maximum, or have
  no shift on a required weekday (Tuesday or Thursday by default).

**Repeat weekly** fills the whole season in one go, until the signup deadline: tick the
shifts you come to every week, pick a subteam for each, preview, then add. The preview lists
the dates it skips (full days, which you add by hand) and the weeks that will still break a
weekly rule. It only adds, never drops, and running it twice adds nothing new.

## Home

A greeting, the person's roles and subteams, and their shifts for the next seven days. With
nothing this week it shows the next shift; with no signups at all it shows the signup
deadline and a button to start.

## Calendar

- **Season map:** the whole season on one phone-width grid, a row per week, showing only
  your own shifts. Full days, no-meeting days and competitions stand out, and kickoff and the
  last meeting are labeled. Tapping a week opens it below.
- **Week and month views** of the team calendar: every shift with its time, cancelled shifts
  marked, special dates labeled. Planners get a link from each shift to its edit page.

The calendar never shows coverage; that lives on Coverage.

## Coverage

One week at a time, with a subteam filter.

- Each shift shows its mentors, members and total. The **mentor seats** show how many of the
  required mentor places are filled, and a shift below the minimum is flagged.
- Each subteam's member count is colored against its targets: below the minimum, at the
  goal, at optimal.
- **Mentor gaps:** every upcoming shift short of mentors.
- **Member gaps:** upcoming shifts where a subteam is below its member minimum.
- **Days without the lead:** meeting days where neither a subteam's lead nor its assistant
  lead is signed up, for the subteams you can open on My subteam.
- A shift's **roster**: names by subteam, each marked member or mentor, plus running late,
  who dropped and why, according to the viewer's role.

## My subteam

For a subteam's leads, its mentors and planners:

- **Not signed up yet:** members of the subteam with no signups this season, to chase before
  the deadline.
- **Below the weekly minimum:** members whose primary subteam it is, with upcoming weeks that
  break a weekly rule, and how many.
- **Subteam calendar link:** a feed of who from the subteam is signed up for each shift.
- **CSV export** of the subteam's signups.
- **Skills** (subteams with required skills): upcoming shifts where nobody signed up holds a
  required skill, and an import for the sign-off chart (a CSV with one column per skill).

## Meals

For meal coordinators and planners: a table four weeks at a time with each meal's date,
which meal, the headcount and the split of members and mentors. Each person counts once per
meal. Counts only; the page never loads names.

## Calendar feeds

- **Parent calendar link:** each member can make a private iCal link to their own shifts for
  their parents to subscribe to in Google Calendar or on a phone. Drops and cancellations
  update it. Resetting it makes a new link and the old one stops working. A planner can turn
  it off.
- **Subteam feed:** per subteam, made or reset by its leads, its mentors or planners, listing
  who from the subteam is signed up for each shift.

Feeds are long random URLs. The parent feed carries shift times and the subteam, never names
of other people or reasons.

## Planner

- **People and signups:** find anyone by name or subteam and edit their week exactly as they
  would, including Repeat weekly. An edit that breaks a rule shows a warning naming the rule;
  saving anyway is recorded with the planner's name.
- **Roster import:** upload or paste the CSV, see every bad line and a preview of the
  changes, then apply. People left out are deactivated, never deleted.
- **Team:** number, name and brand color. The color generates the app's whole color scheme.
- **Season settings:** name, dates, signup deadline, rule thresholds and reminder times.
- **Shift templates, Special dates, Calendar changes** and single-shift editing, as above.
- **Subteams:** each subteam's Slack webhook (with a test message) and member targets per
  shift: minimum, goal, optimal and cap.

## Slack

- The planners' channel hears when, after the deadline, a mentor's drop leaves a shift short
  of mentors, and when an in-app roster import leaves upcoming shifts short.
- A subteam's channel hears about drops after the deadline (marked late within 24 hours of
  the shift), gets a reminder a few days before the signup deadline with how many people
  whose primary subteam it is have not signed up, and the evening before each meeting day gets that day's headcounts.

Messages never carry reasons, notes or emails.

## Accessibility and devices

The interface follows Material 3 and targets WCAG 2.2 AA in light and dark, checked with axe
on every screen. The full signup and drop flow works on a 390 px phone. Light, dark or the
device's setting is a choice in the top bar, and a higher-contrast scheme follows the
system's "increase contrast" setting.
