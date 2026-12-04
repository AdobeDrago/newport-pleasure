# Design agent guidance

- Follow the repository root AGENTS.md. Do not modify vendored scripts/aem.js.
- Read README.md in this folder before changing tokens.
- Design values come from the original website, never from the EDS preview.
  Re-measure when evidence is missing. Do not guess or approximate values.
- Never copy values from another brand's repository. Only the architecture is shared.
- Use the DTCG 2025.10 format in tokens.json: `$type`, `$value`, `$description`,
  structured color/dimension/duration values and `{path}` aliases.
- Preserve reference -> system -> component. Only `reference` holds literals.
  System roles alias reference/system tokens. Component tokens alias system roles.
- Reference tokens with `status: placeholder` are not approved values. Fill a
  placeholder by replacing `$value` and deleting the status. Never invent a value
  to make a token resolve.
- Edit tokens.json, then run `npm run tokens:build`. Never hand-edit tokens.css or themes/*.css.
  Keep generation dependency-free and development-only; EDS serves committed CSS.
- Use a token for design-language values (see "Values intentionally left as CSS" in README.md
  for what stays literal). Never change default block styling as a side effect of tokenizing;
  verify old and new CSS resolve to identical values before finishing.
- Do not use CSS variables in media-query conditions or `@font-face` descriptors.
  Keep documented breakpoint tokens aligned with literal media queries and JS.
- Do not invent success, warning or error colors the site does not use.
- Preserve original font binaries and image assets.
- Validate with `npm run tokens:check`, `npm run test:tokens`, `npm run lint`
  and `git diff --check`. Source JSON and generated CSS must stay synchronized.
