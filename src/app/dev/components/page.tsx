import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  AssistChip,
  Badge,
  Banner,
  Button,
  Card,
  Checkbox,
  ChipRow,
  CircularProgress,
  Divider,
  LinkChip,
  Fab,
  FilterChip,
  Icon,
  IconButton,
  LinearProgress,
  List,
  ListItem,
  ListItemLink,
  MentorSeats,
  Radio,
  SectionHeader,
  SegmentedButton,
  Select,
  Switch,
  TextArea,
  TextField,
  ThemeToggle,
  Tooltip,
  TopAppBar,
  WeekPicker,
} from "@/components/m3";
import { isDevLoginEnabled } from "@/lib/dev-login-guard";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { parseThemeMode, THEME_COOKIE } from "@/lib/theme/mode";
import { ROLES } from "@/lib/theme/scheme";
import { Interactive } from "./interactive";
import { SeedPreview } from "./seed-preview";

export const dynamic = "force-dynamic";
export const metadata = { title: "Components · OtterSchedule (dev)" };

// Full class names, so Tailwind sees them.
const TYPE = [
  ["display-s", "text-display-s"], ["headline-l", "text-headline-l"], ["headline-m", "text-headline-m"],
  ["headline-s", "text-headline-s"], ["title-l", "text-title-l"], ["title-m", "text-title-m"], ["title-s", "text-title-s"],
  ["body-l", "text-body-l"], ["body-m", "text-body-m"], ["body-s", "text-body-s"],
  ["label-l", "text-label-l"], ["label-m", "text-label-m"], ["label-s", "text-label-s"],
] as const;
const SHAPES = [
  ["shape-xs", "rounded-shape-xs", "shadow-none", 0], ["shape-sm", "rounded-shape-sm", "shadow-elevation-1", 1],
  ["shape-md", "rounded-shape-md", "shadow-elevation-2", 2], ["shape-lg", "rounded-shape-lg", "shadow-elevation-3", 3],
  ["shape-xl", "rounded-shape-xl", "shadow-elevation-4", 4], ["shape-full", "rounded-shape-full", "shadow-elevation-5", 5],
] as const;

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const PAIRS = ROLES.filter((r) => !r.startsWith("on") && !["shadow", "scrim", "inversePrimary", "outline", "outlineVariant"].includes(r));
const onOf = (r: string) => {
  if (r.startsWith("surfaceContainer") || ["surfaceDim", "surfaceBright"].includes(r)) return "onSurface";
  if (r === "inverseSurface") return "inverseOnSurface";
  return `on${r[0].toUpperCase()}${r.slice(1)}`;
};

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className="text-headline-s">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The Material 3 component gallery, for building and reviewing screens. Development only:
 * it exists exactly when the dev login does.
 */
export default async function ComponentGallery() {
  if (!isDevLoginEnabled()) notFound();
  const [team, jar] = await Promise.all([getTeam(), cookies()]);
  const mode = parseThemeMode(jar.get(THEME_COOKIE)?.value);

  return (
    <div className="mx-auto max-w-5xl pb-24">
      <TopAppBar
        title="Components"
        subtitle={`${teamLabel(team)} · seed ${team.brandColor}`}
      />
      <main className="space-y-12 px-4 pt-4">
        <ThemeToggle mode={mode} />
        <Section id="color" title="Color roles">
          <p className="max-w-prose text-body-m text-on-surface-variant">
            Generated from the team&apos;s brand color with the Fidelity scheme: the brand color itself is the primary
            container. Each swatch shows its on-color text. Switch the theme above to see dark.
          </p>
          <ul className="grid grid-cols-2 gap-2 medium:grid-cols-4">
            {PAIRS.map((r) => (
              <li
                key={r}
                className="rounded-shape-sm p-3"
                style={{ background: `var(--md-sys-color-${kebab(r)})`, color: `var(--md-sys-color-${kebab(onOf(r))})` }}
              >
                <span className="block text-label-l">{kebab(r)}</span>
                <span className="block text-body-s">on: {kebab(onOf(r))}</span>
              </li>
            ))}
            {(["success", "warning"] as const).flatMap((c) => [
              <li key={c} className="rounded-shape-sm p-3" style={{ background: `var(--md-sys-color-${c})`, color: `var(--md-sys-color-on-${c})` }}>
                <span className="block text-label-l">{c}</span>
                <span className="block text-body-s">custom, harmonized</span>
              </li>,
              <li key={`${c}-c`} className="rounded-shape-sm p-3" style={{ background: `var(--md-sys-color-${c}-container)`, color: `var(--md-sys-color-on-${c}-container)` }}>
                <span className="block text-label-l">{c}-container</span>
                <span className="block text-body-s">custom, harmonized</span>
              </li>,
            ])}
          </ul>
        </Section>

        <Section id="other-teams" title="Another team's colors">
          <SeedPreview initial={team.brandColor}>
            <div className="flex flex-wrap items-center gap-3">
              <Button icon="event_available">Sign up</Button>
              <Button variant="tonal">Repeat weekly</Button>
              <Button variant="outlined">Drop</Button>
              <MentorSeats mentors={1} min={2} />
              <MentorSeats mentors={3} min={2} />
              <FilterChip defaultChecked>Fabrication</FilterChip>
            </div>
          </SeedPreview>
        </Section>

        <Section id="type" title="Type scale (Roboto Flex)">
          <ul className="space-y-2">
            {TYPE.map(([name, cls]) => (
              <li key={name} className="flex items-baseline gap-4">
                <span className="w-24 shrink-0 text-label-s text-on-surface-variant">{name}</span>
                <span className={cls}>Tuesday evening, Fabrication</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="shape" title="Shape and elevation">
          <div className="flex flex-wrap gap-4">
            {SHAPES.map(([name, radius, shadow, level]) => (
              <div
                key={name}
                className={`grid size-24 place-content-center gap-1 bg-surface-container-low text-center text-label-m text-on-surface-variant ${radius} ${shadow}`}
              >
                {name}
                <span className="text-label-s">elevation {level}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section id="mentor-seats" title="Mentor seats (signature)">
          <p className="max-w-prose text-body-m text-on-surface-variant">
            Every shift shows its mentor minimum as seats. Short of the minimum, the group turns to the error color and
            says what is missing.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <MentorSeats mentors={0} min={2} />
            <MentorSeats mentors={1} min={2} />
            <MentorSeats mentors={2} min={2} />
            <MentorSeats mentors={4} min={2} />
            <MentorSeats mentors={2} min={3} />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-body-m">
            Compact, for calendar cells:
            <MentorSeats mentors={0} min={2} variant="compact" />
            <MentorSeats mentors={1} min={2} variant="compact" />
            <MentorSeats mentors={2} min={2} variant="compact" />
            <MentorSeats mentors={3} min={2} variant="compact" />
          </div>
          <Card variant="outlined" className="max-w-md p-0">
            <List className="py-0">
              <ListItemLink
                href="#"
                overline="Tue, Feb 2 · 6:00–9:00 pm"
                headline="Weekday evening"
                supporting={<MentorSeats mentors={1} min={2} className="mt-1" />}
              />
              <Divider />
              <ListItemLink
                href="#"
                overline="Sat, Feb 6 · 9:00 am–1:00 pm"
                headline="Saturday morning"
                supporting={<MentorSeats mentors={3} min={2} className="mt-1" />}
              />
            </List>
          </Card>
        </Section>

        <Section id="buttons" title="Buttons">
          <div className="flex flex-wrap items-center gap-3">
            <Button icon="event_available">Sign up</Button>
            <Button variant="tonal" icon="repeat">
              Repeat weekly
            </Button>
            <Button variant="outlined">Drop</Button>
            <Button variant="text">Cancel</Button>
            <Button variant="elevated">Elevated</Button>
            <Button variant="danger" icon="delete">
              Remove template
            </Button>
            <Button disabled>Disabled</Button>
            <Button pending>Saving…</Button>
            <Button size="lg" icon="check">
              Save season
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <IconButton icon="edit" label="Edit shift" />
            <IconButton icon="notifications" label="Reminders on" aria-pressed />
            <IconButton icon="add" label="Add" variant="filled" />
            <IconButton icon="content_copy" label="Copy link" variant="tonal" />
            <IconButton icon="search" label="Search" variant="outlined" />
            <Tooltip text="Sends a test message to the channel">
              <IconButton icon="send" label="Send test message" variant="outlined" />
            </Tooltip>
            <span className="relative inline-flex">
              <IconButton icon="calendar_month" label="Calendar changes" />
              <Badge count={3} label="3 calendar changes pending" className="absolute top-1 right-1" />
            </span>
            <Fab icon="add">Sign up</Fab>
            <Fab icon="edit" aria-label="Edit" />
          </div>
        </Section>

        <Section id="fields" title="Text fields and selects">
          <form className="grid max-w-2xl gap-4 medium:grid-cols-2" action="#">
            <TextField label="Team name" name="n1" defaultValue="Up-A-Creek Robotics" />
            <TextField label="Search people" name="n2" leadingIcon="search" supportingText="Name, email or subteam" />
            <TextField label="Late-drop window" name="n3" type="number" defaultValue={24} suffix="hours" />
            <TextField label="Signup deadline" name="n4" type="date" defaultValue="2026-12-31" />
            <TextField label="Team number" name="n5" defaultValue="16.5" error="Team number: a whole number, or blank." />
            <TextField label="Disabled" name="n6" disabled defaultValue="Read only" />
            <Select label="Subteam" name="s1" defaultValue="Fabrication">
              <option>Hardware Design</option>
              <option>Fabrication</option>
              <option>Robot Software</option>
            </Select>
            <Select label="Reason" name="s2" defaultValue="" error="Pick a reason for this drop.">
              <option value="" disabled>
                Choose…
              </option>
              <option>Sick</option>
              <option>Conflict</option>
            </Select>
            <TextArea label="Note for planners" name="t1" className="medium:col-span-2" supportingText="Only mentors and planners see notes." />
          </form>
          <Card variant="filled" className="max-w-md space-y-4">
            <p className="text-title-s">Inside a filled card</p>
            <TextField label="Webhook URL" name="w" type="url" />
          </Card>
        </Section>

        <Section id="selection" title="Checkboxes, radios, switches, chips, segmented buttons">
          <div className="grid gap-6 medium:grid-cols-2">
            <fieldset>
              <legend className="mb-1 text-title-s">Required weekdays</legend>
              <Checkbox name="d" value="2" defaultChecked>
                Tuesday
              </Checkbox>
              <br />
              <Checkbox name="d" value="4" defaultChecked>
                Thursday
              </Checkbox>
              <br />
              <Checkbox name="d" value="1">
                Monday
              </Checkbox>
              <br />
              <Checkbox name="d" value="0" disabled>
                Sunday (disabled)
              </Checkbox>
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-title-s">Drop reason</legend>
              <Radio name="reason" value="sick" defaultChecked>
                Sick
              </Radio>
              <br />
              <Radio name="reason" value="conflict">
                Conflict
              </Radio>
              <br />
              <Radio name="reason" value="late" disabled>
                Running late (disabled)
              </Radio>
            </fieldset>
            <div className="max-w-sm">
              <Switch name="reminders" defaultChecked>
                Slack reminders
              </Switch>
              <Switch name="meals">Serve meals on full days</Switch>
            </div>
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <FilterChip name="sub" defaultChecked>
                  Fabrication
                </FilterChip>
                <FilterChip name="sub">Robot Software</FilterChip>
                <FilterChip name="sub">Hardware Design</FilterChip>
                <AssistChip icon="link">Copy calendar link</AssistChip>
              </div>
              <SegmentedButton
                name="view"
                legend="Calendar view"
                value="week"
                options={[
                  { value: "week", label: "Week" },
                  { value: "month", label: "Month" },
                ]}
              />
              <br />
              <SegmentedButton
                name="code"
                legend="Shift"
                value={["M", "E"]}
                multiple
                options={[
                  { value: "M", label: "M" },
                  { value: "A", label: "A" },
                  { value: "E", label: "E" },
                ]}
              />
            </div>
          </div>
        </Section>

        <Section id="chip-row" title="Chip row">
          <p className="max-w-prose text-body-m text-on-surface-variant">
            Scrolls sideways with no scrollbar; chips that don&apos;t fit fade at the edge where more are hidden. The
            selected chip scrolls into view on load. The second row fits, so it has no fade.
          </p>
          <div className="max-w-md space-y-2">
            <ChipRow label="Gallery: subteams">
              <LinkChip href="#chip-row">All subteams</LinkChip>
              {["Fabrication", "Robot Software", "Hardware Design", "Assembly and Integration", "Outreach", "Strategy"].map((n) => (
                <LinkChip key={n} href="#chip-row" selected={n === "Outreach"}>
                  {n}
                </LinkChip>
              ))}
            </ChipRow>
            <ChipRow label="Gallery: views">
              <LinkChip href="#chip-row" selected>
                Week
              </LinkChip>
              <LinkChip href="#chip-row">Month</LinkChip>
            </ChipRow>
          </div>
        </Section>

        <Section id="containers" title="Cards and lists">
          <div className="grid gap-4 medium:grid-cols-3">
            {(["filled", "elevated", "outlined"] as const).map((v) => (
              <Card key={v} variant={v}>
                <p className="text-label-m text-on-surface-variant">Sat, Feb 6</p>
                <p className="text-title-m">Saturday afternoon</p>
                <p className="text-body-m text-on-surface-variant">12:00–5:00 pm · Lunch</p>
                <p className="mt-2 text-label-s text-on-surface-variant">{v} card</p>
              </Card>
            ))}
          </div>
          <Card variant="outlined" className="max-w-md p-0">
            <SectionHeader>Fabrication</SectionHeader>
            <List className="pt-0">
              <ListItem leadingIcon="person" headline="Avery Testwell" supporting="Lead · signed up 3 of 3" trailing="Lead" />
              <ListItem leadingIcon="person" headline="Blake Mockford" supporting="Signed up 2 of 3" />
              <ListItemLink href="#" leadingIcon="groups" headline="Everyone on Fabrication" supporting="12 members, 2 mentors" />
            </List>
          </Card>
        </Section>

        <Section id="feedback" title="Banners, progress">
          <div className="max-w-2xl space-y-3">
            <Banner tone="error" title="This change breaks a rule">
              Tue, Feb 2 · Weekday evening drops below 2 mentors.
            </Banner>
            <Banner tone="warning" title="Below the weekly minimum">
              2 of the 3 shifts a week needed.
            </Banner>
            <Banner tone="success">Fabrication is at its goal on Saturday morning.</Banner>
            <Banner tone="info" action={<Button variant="text">Review changes</Button>}>
              4 calendar changes pending.
            </Banner>
            <LinearProgress value={0.6} label="Roster import" />
            <LinearProgress label="Loading coverage" />
            <div className="flex items-center gap-3 text-body-m">
              <CircularProgress label="Loading" size={24} /> Loading shifts…
            </div>
          </div>
        </Section>

        <Section id="week-picker" title="Week picker">
          <p className="max-w-prose text-body-m text-on-surface-variant">
            The week label on Schedule. Opens a month grid, modal under 600px and docked from 600px; any day goes to its
            week. Days outside the season are disabled; today is outlined, the week shown is a band, and a dot marks the
            days signed up for.
          </p>
          <WeekPicker
            label="Feb 15 – Feb 21"
            week="2027-02-15"
            bounds={{ min: "2027-01-09", max: "2027-04-25" }}
            today="2027-02-16"
            marked={["2027-02-02", "2027-02-06", "2027-02-16", "2027-02-20", "2027-03-02"]}
            hrefPrefix="/dev/components?week="
          />
        </Section>

        <Section id="interactive" title="Dialog, snackbar, navigation">
          <Interactive />
        </Section>

        <p className="flex items-center gap-2 text-body-s text-on-surface-variant">
          <Icon name="info" size={18} /> Development only: this page exists only when the dev login does.
        </p>
      </main>
    </div>
  );
}
