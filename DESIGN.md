---
name: OtterSchedule
description: Build-season shift signup for FRC teams, in standard Material 3 seeded from each team's brand color.
colors:
  primary: "#345caa"
  on-primary: "#ffffff"
  primary-container: "#6f94e6"
  on-primary-container: "#000000"
  inverse-primary: "#afc6ff"
  secondary: "#515e7e"
  on-secondary: "#ffffff"
  secondary-container: "#ccdaff"
  on-secondary-container: "#0c1b37"
  tertiary: "#765a00"
  on-tertiary: "#ffffff"
  tertiary-container: "#b99010"
  on-tertiary-container: "#000000"
  error: "#ba1a1a"
  on-error: "#ffffff"
  error-container: "#ffdad6"
  on-error-container: "#410002"
  success: "#006c49"
  on-success: "#ffffff"
  success-container: "#c2ecd3"
  on-success-container: "#002113"
  warning: "#994719"
  on-warning: "#ffffff"
  warning-container: "#ffdbcc"
  on-warning-container: "#311304"
  surface: "#faf8ff"
  on-surface: "#1a1b21"
  surface-variant: "#e0e2ef"
  on-surface-variant: "#434651"
  surface-dim: "#dad9e0"
  surface-bright: "#faf8ff"
  surface-container-lowest: "#ffffff"
  surface-container-low: "#f3f3fa"
  surface-container: "#eeedf4"
  surface-container-high: "#e8e7ef"
  surface-container-highest: "#e2e2e9"
  inverse-surface: "#2f3036"
  inverse-on-surface: "#f1f0f7"
  outline: "#747782"
  outline-variant: "#c3c6d3"
  scrim: "#000000"
typography:
  display-l:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.5625rem"
    fontWeight: 400
    lineHeight: "4rem"
    letterSpacing: "-0.015625rem"
  display-m:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.8125rem"
    fontWeight: 400
    lineHeight: "3.25rem"
  display-s:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 400
    lineHeight: "2.75rem"
  headline-l:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 400
    lineHeight: "2.5rem"
  headline-m:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 400
    lineHeight: "2.25rem"
  headline-s:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: "2rem"
  title-l:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 400
    lineHeight: "1.75rem"
  title-m:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: "1.5rem"
    letterSpacing: "0.009375rem"
  title-s:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
    letterSpacing: "0.00625rem"
  body-l:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
    letterSpacing: "0.03125rem"
  body-m:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
    letterSpacing: "0.015625rem"
  body-s:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
    letterSpacing: "0.025rem"
  label-l:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
    letterSpacing: "0.00625rem"
  label-m:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: "1rem"
    letterSpacing: "0.03125rem"
  label-s:
    fontFamily: "Roboto Flex Variable, Roboto, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: "1rem"
    letterSpacing: "0.03125rem"
rounded:
  shape-xs: "4px"
  shape-sm: "8px"
  shape-md: "12px"
  shape-lg: "16px"
  shape-xl: "28px"
  shape-full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
components:
  button-filled:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-full}"
    padding: "0 24px"
    height: "40px"
  button-filled-lg:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.title-s}"
    rounded: "{rounded.shape-full}"
    padding: "0 24px"
    height: "48px"
  button-tonal:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-full}"
    padding: "0 24px"
    height: "40px"
  button-outlined:
    textColor: "{colors.primary}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-full}"
    padding: "0 24px"
    height: "40px"
  button-text:
    textColor: "{colors.primary}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-full}"
    padding: "0 12px"
    height: "40px"
  button-elevated:
    backgroundColor: "{colors.surface-container-low}"
    textColor: "{colors.primary}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-full}"
    padding: "0 24px"
    height: "40px"
  button-danger:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-error}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-full}"
    padding: "0 24px"
    height: "40px"
  icon-button:
    textColor: "{colors.on-surface-variant}"
    rounded: "{rounded.shape-full}"
    size: "40px"
  fab:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.on-primary-container}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-lg}"
    padding: "0 20px 0 16px"
    height: "56px"
  text-field:
    textColor: "{colors.on-surface}"
    typography: "{typography.body-l}"
    rounded: "{rounded.shape-xs}"
    padding: "16px"
    height: "56px"
  chip:
    textColor: "{colors.on-surface-variant}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-sm}"
    padding: "0 16px"
    height: "32px"
  chip-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-sm}"
    padding: "0 16px 0 8px"
    height: "32px"
  segmented-button-selected:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    typography: "{typography.label-l}"
    rounded: "{rounded.shape-full}"
    padding: "0 12px"
    height: "40px"
  card-outlined:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.shape-md}"
    padding: "16px"
  card-filled:
    backgroundColor: "{colors.surface-container-highest}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.shape-md}"
    padding: "16px"
  card-elevated:
    backgroundColor: "{colors.surface-container-low}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.shape-md}"
    padding: "16px"
  list-item:
    textColor: "{colors.on-surface}"
    typography: "{typography.body-l}"
    padding: "8px 16px"
    height: "56px"
  nav-indicator-active:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    rounded: "{rounded.shape-full}"
    width: "56px"
    height: "32px"
  navigation-bar:
    backgroundColor: "{colors.surface-container}"
    typography: "{typography.label-m}"
    height: "64px"
  navigation-rail:
    backgroundColor: "{colors.surface}"
    typography: "{typography.label-m}"
    width: "80px"
  top-app-bar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.title-l}"
    height: "64px"
  dialog:
    backgroundColor: "{colors.surface-container-high}"
    textColor: "{colors.on-surface}"
    typography: "{typography.headline-s}"
    rounded: "{rounded.shape-xl}"
    padding: "24px"
  snackbar:
    backgroundColor: "{colors.inverse-surface}"
    textColor: "{colors.inverse-on-surface}"
    typography: "{typography.body-m}"
    rounded: "{rounded.shape-xs}"
    padding: "4px 4px 4px 16px"
  tooltip:
    backgroundColor: "{colors.inverse-surface}"
    textColor: "{colors.inverse-on-surface}"
    typography: "{typography.body-s}"
    rounded: "{rounded.shape-xs}"
    padding: "4px 8px"
  banner-info:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    rounded: "{rounded.shape-md}"
    padding: "16px"
  banner-success:
    backgroundColor: "{colors.success-container}"
    textColor: "{colors.on-success-container}"
    rounded: "{rounded.shape-md}"
    padding: "16px"
  banner-warning:
    backgroundColor: "{colors.warning-container}"
    textColor: "{colors.on-warning-container}"
    rounded: "{rounded.shape-md}"
    padding: "16px"
  banner-error:
    backgroundColor: "{colors.error-container}"
    textColor: "{colors.on-error-container}"
    rounded: "{rounded.shape-md}"
    padding: "16px"
  mentor-seats:
    backgroundColor: "{colors.surface-container-high}"
    textColor: "{colors.on-surface-variant}"
    typography: "{typography.label-m}"
    rounded: "{rounded.shape-sm}"
    padding: "4px 8px 4px 4px"
  mentor-seats-short:
    backgroundColor: "{colors.error-container}"
    textColor: "{colors.on-error-container}"
    typography: "{typography.label-m}"
    rounded: "{rounded.shape-sm}"
    padding: "4px 8px 4px 4px"
  mentor-seat-filled:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.shape-sm}"
    size: "24px"
  mentor-seat-filled-short:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-error}"
    rounded: "{rounded.shape-sm}"
    size: "24px"
---

# Design System: OtterSchedule

## Overview

**Creative North Star: "The Team's Own Material"**

OtterSchedule is standard Material 3, recognizably each team's own, with the safety rule always visible. The whole color scheme is generated from one input, the team's brand color, using the Fidelity variant so the team's color is not just a hint: it *is* the primary container, and every other role is derived from it. Team 1619's seed is Colorado Sky, so the values in this file are Team 1619's light scheme. Another instance with another seed gets a different, equally complete scheme from the same code (`src/lib/theme/scheme.ts`), in light, dark and a medium-contrast scheme for `prefers-contrast: more`. The hex values in the frontmatter are the reference instance; the roles are the system.

It is a working tool, used on phones by members and mentors signing up at the last minute and on laptops by planners running the season. Density follows Material 3 defaults: 40px controls inside 48px touch targets, 56px fields and list rows, a single type family on the M3 type scale. Depth comes from tonal surface containers first; shadows are the M3 elevation levels and stay reserved for things that float or invite a press. Motion shows state and nothing else.

The system refuses two things: the grey admin-panel default (a neutral screen with one accent), and decoration on a working tool. Every color, shape and shadow comes from an M3 role or scale step; nothing is invented for flavor.

**Key Characteristics:**
- One seed color generates every role; the team's own color is the primary container (Fidelity scheme).
- Text on containers is lifted to at least 7:1 where the palette allows (10:1 in the high-contrast scheme).
- Tonal surfaces over shadows; M3 elevation levels 1 to 5 only where an element floats or lifts on hover.
- Roboto Flex on the full M3 type scale, sentence case, tabular figures for times and counts.
- M3 shapes: full-round buttons, 12px cards, 4px fields, 28px dialogs.
- Material Symbols Rounded, compiled to inline SVG.
- The signature: Mentor Seats, the mentor minimum drawn as seats that turn error-red when short.

## Colors

A complete Material 3 tonal scheme grown from the team's brand color, with two custom roles (success, warning) harmonized toward it.

### Primary
- **Deep Sky** (primary): the one main action on a view (filled buttons, the active switch track, checked checkboxes and radios, filled mentor seats, the focused field outline, links and outlined/text button labels). A deeper tone of the seed chosen for contrast with white.
- **Colorado Sky** (primary-container): the team's own brand color, unaltered. Carries the FAB and text selection. On it, text is lifted to black for 7:1.
- **Pale Sky** (inverse-primary): actions on inverse surfaces, such as the snackbar's Undo.

### Secondary
- **Slate Blue** (secondary): the focus ring color on every control, and the dialog's header icon.
- **Mist Blue** (secondary-container): every selected or "on" state that is not a main action: tonal buttons, the active navigation indicator, selected chips and segments, info banners, the linear progress track.

### Tertiary
- **Old Gold** (tertiary): competitions on the season map, as an outline on the day and the competition's name in tertiary on the day's surface, never as a fill. Keep it for that kind of contrasting marker, not as decoration.

### Semantic
- **Alarm Red** (error / error-container): errors, destructive buttons, badges, and every short-of-minimum state, including Mentor Seats.
- **Pine Green** (success / success-container): goals met. Harmonized from #1e8e3e toward the brand hue; the container is held to chroma 24 so it stays calm.
- **Ember** (warning / warning-container): below-minimum warnings that do not block. Harmonized from #b06000 toward the brand hue, calm container as above.

### Neutral
- **Cool Paper** (surface): the page and the top app bar and navigation rail.
- **Ink** (on-surface): body text and headings.
- **Graphite** (on-surface-variant): supporting text, list metadata, inactive icons, resting field labels.
- **Surface containers** (lowest to highest): tonal steps for nesting; navigation bar on surface-container, elevated cards and buttons on surface-container-low, filled cards on surface-container-highest, dialogs and the resting Mentor Seats group on surface-container-high.
- **Outline** (outline): text field and outlined button strokes, segmented buttons.
- **Soft Outline** (outline-variant): card borders, chip borders, dividers, the scrollbar thumb.
- **Night** (inverse-surface / inverse-on-surface): snackbars and tooltips.

### Named Rules
**The One Seed Rule.** Every interface color is a role generated from the team's brand color by `scheme.ts`. Never hard-code a hex in a component; use the role (`bg-primary`, `text-on-surface-variant`). A screen that looks right only for Team 1619's seed is wrong.

**The 7:1 On-Container Rule.** Text on primary, secondary, tertiary, error, success and warning containers is lifted to at least 7:1 where the palette allows, so a selected state never reads dimmer than an unselected one.

**The One Fill Rule (season map).** Signed up is the map's only solid fill, in primary; every other day state is a surface, an outline or stripes. Primary and tertiary share a tone in the generated scheme, so two fills could not be told apart; signed-up blocks keep 3:1 against every day background.

**The Calm Success Rule.** Success and warning containers stay low-chroma; "goal met" never outshouts an error.


## Typography

**Display Font:** Roboto Flex Variable (with Roboto, ui-sans-serif, system-ui)
**Body Font:** Roboto Flex Variable (same family)

**Character:** One well-tuned variable family with optical sizing on, set on the Material 3 type scale. Hierarchy comes from the scale's size and weight steps, not from a second family.

### Hierarchy
- **Display** (400, 57 / 45 / 36px): rare; reserved for large standalone numbers or empty-state statements. No shipped component uses it.
- **Headline** (400, 32 / 28 / 24px): headline-s titles dialogs and gallery sections.
- **Title** (400 for L at 22px; 500 for M at 16px and S at 14px): title-l is the top app bar title; title-s carries section headers, banner titles, fieldset legends, and the large button label.
- **Body** (400, 16 / 14 / 12px): body-l for list headlines, field values and selection labels; body-m for supporting text, snackbars and dialog content; body-s for field support text, floated labels and tooltips. Keep running prose to `max-w-prose`.
- **Label** (500, 14 / 12 / 11px): label-l on buttons, chips and segments; label-m for navigation labels, list overlines and Mentor Seats; label-s for badges and list trailing metadata. Sentence case.

### Named Rules
**The Scale-Only Rule.** Text uses the `text-<role>` utilities (display-l through label-s), which carry size, line height, weight and tracking together. No ad hoc font sizes.

**The Tabular Figures Rule.** Tables, `<time>` and anything marked `data-numeric` use tabular figures, so times, dates and counts line up.

## Layout

Material 3 window size classes drive layout: **compact** below 600px (phones; single column, navigation bar along the bottom), **medium** from 600px (navigation rail on the left, 80px wide; two-column form grids), **expanded** from 840px. Spacing follows a 4px grid; the steps in use are 4, 8, 12, 16 and 24px. Screen gutters and list/card padding are 16px; dialogs pad 24px; related controls sit 8 to 12px apart.

Controls are at least 40px tall and every interactive element has a 48px touch target, added around smaller controls without changing their layout. The main phone action can use the 48px large button. Fixed bars respect `env(safe-area-inset-bottom)`, and the snackbar sits above the navigation bar on phones and beside the rail from 600px.

## Elevation & Depth

A hybrid that leans tonal. Surfaces separate by surface-container steps first; shadows are the five Material 3 elevation levels (a key shadow plus an ambient shadow, black at 30% and 15%), used only for elements that float (FAB, dialog, snackbar) or that lift on hover (filled, tonal and danger buttons, elevated and filled card links).

### Shadow Vocabulary
- **Elevation 1** (`0 1px 2px 0 rgb(0 0 0 / 0.3), 0 1px 3px 1px rgb(0 0 0 / 0.15)`): elevated buttons and cards at rest; filled/tonal/danger buttons on hover.
- **Elevation 2** (`0 1px 2px 0 rgb(0 0 0 / 0.3), 0 2px 6px 2px rgb(0 0 0 / 0.15)`): elevated button hover, card-link hover.
- **Elevation 3** (`0 1px 3px 0 rgb(0 0 0 / 0.3), 0 4px 8px 3px rgb(0 0 0 / 0.15)`): FAB, dialog, snackbar.
- **Elevation 4** (`0 2px 3px 0 rgb(0 0 0 / 0.3), 0 6px 10px 4px rgb(0 0 0 / 0.15)`): FAB hover.
- **Elevation 5** (`0 4px 4px 0 rgb(0 0 0 / 0.3), 0 8px 12px 6px rgb(0 0 0 / 0.15)`): defined for the scale; unused.

### Named Rules
**The State Layer Rule.** Interaction feedback is a wash of the element's own content color over it: 8% on hover (pointer devices only), 10% on focus and press. Never a custom hover color.

**The Visible Focus Rule.** Every focusable element shows a 3px secondary-color ring, 2px outside it.

## Shapes

Material 3's shape scale, applied by component family: full-round (9999px) for buttons, icon buttons, segmented button ends, switches, badges and the navigation indicator; extra-small (4px) for text fields, snackbars and tooltips; small (8px) for chips and Mentor Seats; medium (12px) for cards, banners and navigation items' focus shape; large (16px) for the FAB; extra-large (28px) for dialogs. Borders are 1px hairlines in outline or outline-variant; the only dashed stroke in the system is an open mentor seat.

## Components

### Buttons
Common M3 buttons, quiet at rest and decisive when it matters.
- **Shape:** fully rounded (9999px), 40px tall with a 48px touch target; large (48px, title-s label) for the main phone action.
- **Filled:** primary on on-primary, for the one main action of a view.
- **Tonal:** secondary-container, for secondary actions that still matter. **Outlined:** outline stroke, primary label, for alternatives. **Text:** primary label, 12px padding, least emphasis; on a filled container (Home's next-shift card) it takes the container's on-color instead, since primary sits too close to a container of the same hue. **Elevated:** surface-container-low with elevation 1. **Danger:** error on on-error, for destructive actions.
- **Hover / Focus:** state layer plus elevation 1 on filled, tonal and danger; secondary focus ring. Disabled is on-surface at 12% fill and 38% text.
- **Pending:** a spinner replaces the leading icon, the label stays, repeat presses are blocked.
- **Icon buttons:** 40px circles in standard, filled, tonal and outlined variants; a toggle fills its icon when pressed. **FAB:** 56px, primary-container, 16px corners, elevation 3; the one primary action of a screen.

### Chips
- **Style:** 32px tall, 8px corners, outline-variant border, label-l on-surface-variant.
- **State:** selected filter and link chips drop the border, fill with secondary-container and lead with a check mark. Assist chips carry a primary-colored leading icon. Filter chips are native checkboxes or radios.
- **Rows:** a row of chips that may not fit (the subteam filter on Coverage, the subteam switcher on My subteam) is a `ChipRow`. It bleeds to the screen edge and scrolls sideways only, with no scrollbar; chips that don't fit fade out over 32px at the edge where more are hidden, and there is no fade when everything fits. Its 8px vertical padding holds the chips' 48px touch targets and focus ring. The selected chip scrolls into view on load; touch, trackpad, Shift+wheel and moving focus along the chips all scroll it.

### Segmented Buttons
Two to five options in one outlined row of native radios (or checkboxes), 40px tall with full-round ends; the selected segment fills with secondary-container and shows a check mark in place of its icon.

### Cards / Containers
- **Corner Style:** 12px.
- **Background:** outlined (surface with an outline-variant border, the default), filled (surface-container-highest), elevated (surface-container-low with elevation 1).
- **Shadow Strategy:** only elevated cards rest on a shadow; filled and elevated card links lift to elevation 2 on hover.
- **Internal Padding:** 16px.
- **Lists:** 56px rows with 16px gaps; an optional label-m overline (a date over a shift name), a body-l headline and body-m supporting text; navigating rows end in a chevron. Dividers are outline-variant hairlines, optionally inset 16px.
- Never put a card inside a card.

### Inputs / Fields
- **Style:** M3 outlined fields, 56px, 4px corners, 1px outline stroke, transparent fill; body-l value. Server-rendered, no client script.
- **Label:** rests inside the field and floats onto the outline on focus or value (CSS only), sitting on `--field-bg`, which containers with their own color reset (Card, Dialog). Date, time and select fields always float. Guidance goes in supporting text, never a placeholder.
- **Focus:** the outline turns primary and thickens to 2px with an inset shadow; the floated label turns primary.
- **Error / Disabled:** error turns the outline, label, icon and support text error-red and announces the message; disabled drops to on-surface at 12% stroke and 38% text.
- **Selection controls:** native checkbox, radio and switch restyled; the whole row is the 48px target, with a 40px round state layer behind the control.
- **Profile picture editor:** choosing a profile picture opens a crop and straighten dialog (full screen under 600px): a square frame on surface-container-highest with the round avatar cut out of a 50% scrim. Drag, the arrow keys, pinch or the wheel move and zoom; native range sliders in primary set zoom (100–400%) and rotation (±45°, 1° steps), with the value beside each label; icon buttons turn by 90° and Reset goes back. The picture always covers the frame. It uploads a 512 px square; a small round preview with "Crop again" stays by the field.

### Navigation
- **Navigation bar** under 600px: fixed to the bottom on surface-container, 3 to 5 equal destinations, each a 56 by 32px indicator over a label-m label.
- **Navigation rail** from 600px: fixed left, 80px wide, on surface.
- **States:** the current destination fills its indicator with secondary-container, fills its icon and sets its label semibold; others hover with an 8% on-surface wash. A count badge sits on the indicator in error.
- **Top app bar:** sticky, 64px, surface, title-l title with optional body-m subtitle, an optional back control and up to three actions. In the app shell it carries the team name (home link) and, at the end, the account button: the person's initials on primary-container, opening a menu (a native popover on surface-container, elevation 2, anchored under the button) with their name and roles, the theme choice (Light, Dark, Device) and Sign out.
- **More than five destinations:** the rail shows them all. The phone bar keeps the four that matter most (Home, Schedule, Coverage, Planner, in that order of priority) and ends with **More**, which opens a modal bottom sheet listing the rest.
- **Modal bottom sheet:** surface-container-low, extra-large (28px) top corners, a 32 by 4px drag handle that closes it, a 32% scrim; up to 640px wide, centered. It rises with the emphasized-decelerate curve. Inside, destinations are 56px full-round rows (icon and label-l); the current one fills with secondary-container, as in a navigation drawer.
- **Week picker:** the week label on Schedule is a button (title-m, a drop-down arrow) that opens Material's date picker as a month grid, Monday first: modal under 600px (28px corners, scrim) and docked under the label from 600px (16px corners, no scrim), both on surface-container-high at elevation 3. Picking any day goes to its week. The month label opens a list of the season's months; arrows step a month. Days outside the season are disabled at 38%; today is outlined in primary, the week shown is one secondary-container band, and a small primary dot marks days signed up for. Arrow keys, Home, End, Page Up and Page Down move between days; Escape closes.
- **Page header:** every screen opens with an optional text-button back link, a headline-s title and a body-m line of context.

### Feedback
Banners sit in the page flow on 12px corners in info, success, warning and error containers with a leading icon. Empty states (surface-container-low, 16px corners, a 40px icon, a title-m title and what to do next) replace bare "nothing here" lines. Expandable sections are native `<details>` (the Disclosure component): an outlined 12px card, or a plain row inside a list, with a 48px summary and a chevron that turns when open. Snackbars report what just happened, on inverse-surface with at most one action. Tooltips are short hints on inverse-surface, never the only place information lives. Dialogs (28px corners, surface-container-high, elevation 3, scrim at 32%) are only for decisions that must interrupt.

### Mentor Seats (signature)
A shift's mentor minimum drawn as seats: one 24px seat (8px corners) per required mentor, filled with primary and a person icon for each mentor signed up, a dashed 2px error outline for each seat still needed. Short of the minimum, the whole group turns error: the group sits on error-container, filled seats turn error, and the label reads "Needs n mentors" with a warning icon. Met, the group sits on surface-container-high and reads "n mentors". The compact variant (16px seats, no icons, "+n" for extras) fits calendar cells and carries its full count for screen readers. Never color alone: the count is always in the text.

## Do's and Don'ts

### Do:
- **Do** build every screen from `src/components/m3` and the M3 role utilities; the gallery at /dev/components shows every control in its states.
- **Do** test a screen in light, dark and at least one other team's seed before calling it done.
- **Do** show Mentor Seats wherever a shift appears, so the safety rule is never hidden or ambiguous.
- **Do** use one filled button for the main action of a view; tonal, outlined and text for the rest.
- **Do** give every interactive element a 48px touch target and the 3px secondary focus ring.
- **Do** use Material Symbols Rounded through the Icon component, adding names in `scripts/build-icons.ts`; decorative icons stay hidden from screen readers, meaningful ones get a label.
- **Do** keep motion to state changes, with the standard easing (`cubic-bezier(0.2, 0, 0, 1)`) at about 150ms, and honor reduced motion.

### Don't:
- **Don't** hard-code colors or Tailwind's own palette (`blue-500`, `amber-…`); use the M3 roles. The pre-Material-3 names (`muted`, `border`, `danger`, …) no longer exist.
- **Don't** fall back to a neutral grey screen with one accent; surfaces carry the team's tonal tint.
- **Don't** add decoration to the working tool: no gradients, illustrations, or ornaments outside the M3 roles, shapes and elevation levels.
- **Don't** signal a state by color alone; Mentor Seats, banners and errors always carry words.
- **Don't** invent an otter logo or brand mark; none exists yet.
- **Don't** say "student" anywhere on screen; the product says member.
