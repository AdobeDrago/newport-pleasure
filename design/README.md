# newport-pleasure design tokens

This folder holds the design tokens and the tooling that generates CSS from them.
The reference values were **copied from the CSS already in this repository**
(`styles/brand.css` and the block stylesheets) and are **not re-measured against the
live website**. Each reference group's `$description` names the files the values came
from. Block and global CSS consume the tokens, and the legacy variable names in
`styles/brand.css` are now aliases of system tokens.

## Files

| File | Role | Served by EDS |
| --- | --- | --- |
| [tokens.json](./tokens.json) | Source of truth, DTCG 2025.10 format | No (`.hlxignore`) |
| [tokens.css](./tokens.css) | Generated CSS custom properties. Never hand-edit | Yes |
| [token-dictionary.mjs](./token-dictionary.mjs) | Dependency-free resolver, validator and CSS compiler | No |
| [generate-tokens.mjs](./generate-tokens.mjs) | CLI: validates, then writes or `--check`s CSS | No |
| `themes/<name>.tokens.json` | Optional brand-theme overlays | No |
| `themes/<name>.css` | Generated per-theme CSS | Yes |
| [../test/design-tokens.test.mjs](../test/design-tokens.test.mjs) | `node:test` suite | No |

Generation is an authoring-time command. EDS has no build step and serves the
committed CSS.

## Token hierarchy

```
reference  →  system  →  component  →  block / global CSS
(values)      (roles)     (parts)
```

1. **Reference** (`reference.*`) holds original values extracted from the site:
   colors, font families/weights/sizes, line heights, letter spacing, spacing
   scale, container sizes, breakpoints, radii, border widths/styles, shadows,
   opacity, z-index, motion duration and easing. Only this layer may contain
   literals.
2. **System** (`system.*`) holds semantic roles such as `color.brand.primary`,
   `color.text.secondary`, `spacing.section.m`, `typography.heading.font-family`
   and `layout.container.default`. Roles alias a reference token or another
   system role and never contain a literal.
3. **Component** (`component.*`) holds per-component contracts for `header`,
   `footer`, `button`, `cards`, `navigation`, `hero` and `form`. Components alias
   **system roles only**, never reference tokens directly.

Dependencies only point downward. The validator rejects literals above the
reference layer, components that skip the system layer, and references that
point upward.

Example chain:
`reference.color.brand.orange` → `system.color.brand.primary` →
`system.color.action.primary.background.default` →
`component.button.primary.background.default` →
`--newport-component-button-primary-background-default`.

CSS variable names are the token path with dots replaced by hyphens, prefixed
with `--newport-`.

### Placeholders

Every token currently has a real value, so none is a placeholder. The mechanism stays
for adding a slot before its value is known: set
`$extensions["com.newport-pleasure.tokens"].status = "placeholder"` and an inert,
type-valid sentinel `$value` (for example `0px`). DTCG requires a value on every token,
so the sentinel only keeps the file valid. It is **not a design decision**.

- Placeholder tokens are validated but **never emitted**.
- A system or component token is *pending* whenever anything in its alias chain is
  a placeholder, so no token that depends on an unapproved value can ship either.
- When you extract a value, replace the `$value` and delete the `status`
  extension. The token, and every dependent whose chain is now complete, starts
  being emitted automatically.
- Reference names describe the value (`brand.orange`, `size.40`, `spacing.24`). A name is
  an identity: if the value changes, rename the token instead of reusing the name.
- Only reference tokens may be placeholders. Higher layers inherit the state.

### Metadata

Each token carries `category` and `cssProperty` (inherited from groups where
uniform). The validator checks the combination of category, type and CSS property
against a contract table, which catches a spacing value filed as a font size. `scope`
is `runtime` (default) or `evidence`. Evidence tokens, for example raw measurements
kept under `reference.source`, are validated but never emitted, and runtime
tokens cannot depend on them. `pair` links a foreground role to its background
for contrast checks and is propagated through aliases.

## Workflow

```sh
npm run tokens:build   # validate tokens.json, then write tokens.css and themes/*.css
npm run tokens:check   # validate and fail if any generated CSS is stale (CI-safe)
npm run test:tokens    # run the node:test suite
npm run lint           # eslint + stylelint (includes design/*.mjs and design/*.css)
git diff --check
```

### Add or fill a token

1. Edit `tokens.json`.
   - **New value:** add it under `reference` with `$type`, `$value` and a `$description`
     citing where it was measured. Set `category` and `cssProperty` unless a parent
     group already does.
   - **New role:** add it under `system` with `"$value": "{reference.path}"`.
   - **New component part:** add it under `component` with `"$value": "{system.path}"`.
   - **Fill a placeholder:** replace its `$value` and remove its `status` extension.
2. Run `npm run tokens:build`. Errors name the offending token path.
3. Commit `tokens.json` and the regenerated CSS together.

Token values use DTCG structured forms: colors are `{colorSpace: "srgb", components: [r, g, b], alpha?, hex?}`
with 0–1 components, dimensions are `{value, unit}` (`px` or `rem`), durations are `{value, unit}`
(`ms` or `s`), easing is four cubic-bezier numbers, and font families are arrays.
Aliases use `"{path.to.token}"`. Supported types are `color`, `dimension`, `fontFamily`,
`fontWeight`, `number`, `duration`, `cubicBezier`, `strokeStyle` and `shadow`. This is not a
general-purpose DTCG translator.

## EDS integration

[scripts/design-tokens.js](../scripts/design-tokens.js) loads `/design/tokens.css`
with the EDS `loadCSS` helper. `loadEager` in `scripts/scripts.js` starts the load
and waits for it before revealing the page (`body.appear`), so the variables exist
before anything is shown. `head.html` and `404.html` are unchanged. Tokens are declared on `:where(:root)` (specificity 0). The `--newport-`
prefix cannot collide with the boilerplate's existing `--background-color`, `--text-color`
and similar variables, which are untouched.

Global and block CSS consume the tokens, with no literal fallbacks, so `tokens.css` is
the single source of those values. The page is not revealed until it loads.

### Consuming tokens

```css
/* global styles: system roles */
body {
    line-height: var(--newport-system-typography-body-line-height);
}

/* blocks: component tokens */
.footer .footer-strip {
    background-color: var(--newport-component-footer-strip-background);
}
```

`styles/brand.css` keeps the older variable names (`--background-color`, `--brand-orange`,
`--heading-font-size-xxl`, ...) so existing CSS keeps working. They hold no values, only
`var(--newport-system-...)` aliases. Prefer a token name in new CSS.

To tokenize a new value: add the reference value, a system role if the value is shared
(or has a clear role), and a component token if one block uses it, then use the component
token in the block.

Rules:

- Blocks use component tokens and global styles use system tokens. Neither uses reference tokens.
- Never use a token in a media-query condition or `@font-face` descriptor, because custom
  properties cannot be used there. The breakpoint tokens document the thresholds,
  so keep literal media queries and JavaScript aligned with them.
- Scope block CSS to `.blockname`. This follows the repository `AGENTS.md`.
- Tests fail if CSS references an undeclared `--newport-*` variable, if a token is unused
  (a reference not aliased, a role used by no component or CSS), or if a color literal
  (`#hex`, `rgb()`) appears in block or global CSS. While a token is a placeholder, CSS
  must use a fallback.

### Values intentionally left as CSS

Not everything is a token. These stay literal on purpose:

- Measured one-off layout offsets that are not part of a scale, such as `margin: 0 -229px`,
  `padding: 0 69px ...`, `calc(100% - 67px)`, and single-use `51px`, `47px`, `37px`.
- Geometry: image and logo sizes, icon drawing coordinates (hamburger bars, dropdown arrow),
  `100vh`, `100dvh`, percentages, `em` margins, grid and flex structure.
- Keywords and resets: `0`, `normal`, `auto`, `currentcolor`, `transparent`, `opacity: 1`.
- Single-use typography: `letter-spacing: 0.11px`, `0.48px`, `2.304px`, and one-off
  line-heights (`12px`, `21px`, `32px`, `36px`).
- `--nav-height: 0` in `styles/brand.css`, which is unitless on purpose because
  `404.html` uses it in `calc()`.
- `@font-face` rules (`styles/fonts.css`, fallback faces in `styles/styles.css`) and media
  query thresholds (`900px`), because custom properties cannot be used there.

### Themes

Brand themes are overlays, `themes/<name>.tokens.json`. The overlay sets
`$extensions["com.newport-pleasure.tokens"].theme` to a class name, such as `"theme-alt"`.
It can add reference tokens and override existing reference or system tokens, with the same type.
It cannot invent system roles or touch component tokens.

`npm run tokens:build` writes `themes/<name>.css`, which re-declares the **entire** graph
under `:where(.theme-alt)`. This is necessary because `var()` aliases resolve where they
are declared, so overriding only a reference token on a child element would not update the
system and component tokens already resolved on `:root`. Loading a theme is a runtime
decision (for example, `loadCSS('/design/themes/alt.css')` plus the body class) and is not wired yet.

## Dependencies

None added. The tooling uses only Node built-ins (`node:test`, `node:fs`). ESLint and
Stylelint were already in `devDependencies`. Node 20 or later is required for `Object.hasOwn`,
`structuredClone` and `node:test`.
