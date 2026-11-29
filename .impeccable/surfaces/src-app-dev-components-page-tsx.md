---
version: 1
slug: "src-app-dev-components-page-tsx"
primary_target: "src/app/dev/components/page.tsx"
related_targets: ["src/components/m3/index.ts","src/app/globals.css"]
---

# Surface: Material 3 foundation and component gallery (/dev/components)

Scope: the design-system foundation every OtterSchedule screen is built from (tokens, components,
theme), reviewed through the dev-only gallery. Mode: Operate. Screens migrate in Phase 6.

Audience and job: developers building screens; through them, members and mentors on phones
signing up and checking shifts, planners on laptops running the season.

Constraints: Material 3 is pinned by the brief (Tailwind + material-color-utilities, our own
server-first components). Fidelity scheme from the team's brand color (chosen by the user).
WCAG 2.2 AA. Wording: member, never "student".

## Direction contract

THESIS: Standard Material 3, recognizably each team's own, with the safety rule visible. It refuses
the grey admin-panel default (neutral screen, one accent) and refuses decoration on a working tool.

OWN-WORLD: Fidelity M3 scheme from the team color (Team 1619: Colorado Sky #6F94E6 as primary
container, #345CAA primary); tonal surfaces; Roboto Flex on the M3 type scale; M3 shapes
(full-round buttons, 12px cards, 4px fields); Material Symbols Rounded; harmonized success/warning.

STORY: A developer finds every control in its states, in light, dark and another team's color,
and builds a screen without inventing a component.

FIRST VIEWPORT: Top app bar (Components, team and seed), the Light/Dark/Device toggle under it,
then color-role swatches; on phones a single column, from 600px a navigation rail when shown.

FORM: Brief-pinned Material 3 (no roll); signature move: mentor seats, a shift's mentor minimum
drawn as seats, filled per mentor, dashed when still needed, the group turning error-red when short.
seed: none (pinned) — no roll was run: Material 3 was pinned by the user's brief, and new-work.md §3 says "a user- or brief-pinned direction beats the roll, always"; a pinned session "reads the mode's file instead" (mode-operate.md, read).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
