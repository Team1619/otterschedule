# Third-party notices

OtterSchedule is MIT-licensed (see LICENSE). It includes or bundles the following, under their
own licenses.

| Component | Used for | License |
| --- | --- | --- |
| [Material Symbols](https://github.com/google/material-design-icons) (Rounded, via `@material-symbols/svg-400`) | Icon paths compiled into `src/components/m3/icon-paths.ts` | Apache License 2.0 |
| [Material Color Utilities](https://github.com/material-foundation/material-color-utilities) (`@material/material-color-utilities`) | Generating the color scheme from the team's color | Apache License 2.0 |
| [web-push](https://github.com/web-push-libs/web-push) | Sending push notifications (installed from npm, unmodified) | Mozilla Public License 2.0 |
| [Roboto Flex](https://github.com/googlefonts/roboto-flex) (via `@fontsource-variable/roboto-flex`) | The interface typeface, self-hosted | SIL Open Font License 1.1 |

Material Symbols and Material Color Utilities are Copyright Google LLC, licensed under the
Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0. The icon paths in
`src/components/m3/icon-paths.ts` are taken unmodified from the Material Symbols SVG files.

Roboto Flex is Copyright The Roboto Flex Project Authors, licensed under the SIL Open Font
License, Version 1.1: https://openfontlicense.org.

Other npm dependencies are installed from the registry under their own licenses (see each
package in `node_modules` or `package-lock.json`).
