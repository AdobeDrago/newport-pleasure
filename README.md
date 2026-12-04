# Your Project's Title...
Your project's description...

## Environments
- Preview: https://main--newport-pleasure--AdobeDrago.aem.page/
- Live: https://main--newport-pleasure--AdobeDrago.aem.live/

## Documentation

Before using the aem-boilerplate, we recommend you to go through the documentation on https://www.aem.live/docs/ and more specifically:
1. [Developer Tutorial](https://www.aem.live/developer/tutorial)
2. [The Anatomy of a Project](https://www.aem.live/developer/anatomy-of-a-project)
3. [Web Performance](https://www.aem.live/developer/keeping-it-100)
4. [Markup, Sections, Blocks, and Auto Blocking](https://www.aem.live/developer/markup-sections-blocks)

## Installation

```sh
npm i
```

## Linting

```sh
npm run lint
```

## Design tokens

Design tokens live in [design/](design/README.md): `design/tokens.json` is the source and `design/tokens.css` is generated.

```sh
npm run tokens:build   # regenerate CSS from design/tokens.json
npm run tokens:check   # validate and verify generated CSS is current
npm run test:tokens    # token test suite
```

## Local development

1. Create a new repository based on the `aem-boilerplate` template
1. Add the [AEM Code Sync GitHub App](https://github.com/apps/aem-code-sync) to the repository
1. Install the [AEM CLI](https://github.com/adobe/helix-cli): `npm install -g @adobe/aem-cli`
1. Start AEM Proxy: `aem up` (opens your browser at `http://localhost:3000`)
1. Open the `newport-pleasure` directory in your favorite IDE and start coding :)
