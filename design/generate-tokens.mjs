import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  createDictionary, generateCSS, mergeTheme, metadataKey,
} from './token-dictionary.mjs';

// `:where()` keeps specificity at 0 so theme or block rules can always override.
const rootScope = ':where(:root)';
const check = process.argv.includes('--check');
const document = JSON.parse(await readFile(new URL('./tokens.json', import.meta.url), 'utf8'));
const header = '/* Generated from DTCG 2025.10 tokens. Do not edit directly. */\n';
const artifacts = [[new URL('./tokens.css', import.meta.url), header + generateCSS(document, rootScope)]];

// Brand themes: design/themes/<name>.tokens.json -> design/themes/<name>.css.
// Each theme re-emits the full token graph under `.<className>` so aliases re-resolve there.
const themeDirectory = new URL('./themes/', import.meta.url);
const themeFiles = (await readdir(themeDirectory)).filter((name) => name.endsWith('.tokens.json')).sort();
for (const name of themeFiles) {
  const theme = JSON.parse(await readFile(new URL(name, themeDirectory), 'utf8'));
  const className = theme.$extensions?.[metadataKey]?.theme;
  if (!/^[a-z][a-z0-9-]*$/.test(className ?? '')) {
    throw new Error(`Invalid theme contract (set $extensions["${metadataKey}"].theme to a class name): ${name}`);
  }
  artifacts.push([
    new URL(name.replace('.tokens.json', '.css'), themeDirectory),
    header + generateCSS(mergeTheme(document, theme), `:where(.${className})`),
  ]);
}

for (const [output, css] of artifacts) {
  if (check) {
    let current;
    try {
      current = await readFile(output, 'utf8');
    } catch {
      current = undefined;
    }
    if (current !== css) {
      throw new Error(`Generated ${fileURLToPath(output)} is stale. Run npm run tokens:build`);
    }
  } else {
    await writeFile(output, css);
  }
}

const { tokens } = createDictionary(document);
const pending = tokens.filter((token) => token.pending).length;
// eslint-disable-next-line no-console
console.log(`${tokens.length} tokens validated (${tokens.length - pending} extracted, ${pending} placeholder); ${artifacts.length} CSS file(s) ${check ? 'are current' : 'generated'}.`);
