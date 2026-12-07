import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import test from 'node:test';
import {
  createDictionary, dependencyChain, generateCSS, mergeTheme, metadataKey, resolveToken,
  serializeToken,
} from '../design/token-dictionary.mjs';

const cssPrefix = '--newport-';
const rootScope = ':where(:root)';

const designDirectory = new URL('../design/', import.meta.url);
const generator = new URL('generate-tokens.mjs', designDirectory);
const tokenFile = new URL('tokens.json', designDirectory);
const readTokens = () => JSON.parse(readFileSync(tokenFile, 'utf8'));
const meta = (value) => ({ [metadataKey]: value });
const color = (hex) => ({
  colorSpace: 'srgb',
  components: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
  hex,
});

function fixture(t, tokens, themes = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'newport-tokens-'));
  t.after(() => rmSync(directory, { recursive: true }));
  ['generate-tokens.mjs', 'token-dictionary.mjs'].forEach((name) => {
    copyFileSync(new URL(name, designDirectory), join(directory, name));
  });
  mkdirSync(join(directory, 'themes'));
  writeFileSync(join(directory, 'tokens.json'), JSON.stringify(tokens));
  Object.entries(themes).forEach(([name, theme]) => {
    writeFileSync(join(directory, 'themes', name), JSON.stringify(theme));
  });
  return {
    run: (...args) => execFileSync(process.execPath, [join(directory, 'generate-tokens.mjs'), ...args], { encoding: 'utf8', stdio: 'pipe' }),
    read: (name) => readFileSync(join(directory, name), 'utf8'),
    write: (name, content) => writeFileSync(join(directory, name), content),
  };
}

test('committed token CSS is current', () => {
  assert.match(execFileSync(process.execPath, [fileURLToPath(generator), '--check'], { encoding: 'utf8' }), /tokens validated/);
});

test('inherited types and aliases generate scoped variables', (t) => {
  const f = fixture(t, {
    space: { $type: 'dimension', base: { $value: { value: 24, unit: 'px' } }, card: { $value: '{space.base}' } },
  });
  f.run();
  const css = f.read('tokens.css');
  assert.ok(css.includes(`${rootScope} {`));
  assert.match(css, new RegExp(`${cssPrefix}space-base: 24px`));
  assert.match(css, new RegExp(`${cssPrefix}space-card: var\\(${cssPrefix}space-base\\)`));
  f.run('--check');
  f.write('tokens.css', 'stale');
  assert.throws(() => f.run('--check'), /tokens.css is stale/);
});

test('DTCG color alpha, font families and shadow references serialize correctly', (t) => {
  const f = fixture(t, {
    ink: {
      $type: 'color',
      $value: {
        colorSpace: 'srgb', components: [0, 0, 0], alpha: 2 / 15, hex: '#000000',
      },
    },
    family: { $type: 'fontFamily', $value: ['Example Sans', 'sans-serif'] },
    blur: { $type: 'dimension', $value: { value: 12, unit: 'px' } },
    menu: {
      $type: 'shadow',
      $value: {
        color: '{ink}',
        offsetX: { value: 0, unit: 'px' },
        offsetY: { value: 6, unit: 'px' },
        blur: '{blur}',
        spread: { value: 0, unit: 'px' },
      },
    },
  });
  f.run();
  const css = f.read('tokens.css');
  assert.match(css, new RegExp(`${cssPrefix}ink: #0002`));
  assert.match(css, new RegExp(`${cssPrefix}family: "Example Sans", sans-serif`));
  assert.match(css, new RegExp(`${cssPrefix}menu: 0px 6px var\\(${cssPrefix}blur\\) 0px var\\(${cssPrefix}ink\\)`));
});

test('DTCG motion and named stroke tokens serialize correctly', (t) => {
  const f = fixture(t, {
    duration: { $type: 'duration', $value: { value: 250, unit: 'ms' } },
    delay: { $type: 'duration', $value: { value: 0, unit: 's' } },
    easing: { $type: 'cubicBezier', $value: [0.25, 0.1, 0.25, 1] },
    border: { $type: 'strokeStyle', $value: 'solid' },
  });
  f.run();
  const css = f.read('tokens.css');
  assert.match(css, new RegExp(`${cssPrefix}duration: 250ms`));
  assert.match(css, new RegExp(`${cssPrefix}delay: 0s`));
  assert.match(css, new RegExp(`${cssPrefix}easing: cubic-bezier\\(0.25, 0.1, 0.25, 1\\)`));
  assert.match(css, new RegExp(`${cssPrefix}border: solid`));
});

const invalidCases = [
  ['unknown reference', { $type: 'dimension', x: { $value: '{missing}' } }, /Unknown token reference/],
  ['reference cycle', { $type: 'dimension', x: { $value: '{y}' }, y: { $value: '{x}' } }, /Circular token reference/],
  ['mismatched reference type', { x: { $type: 'dimension', $value: '{y}' }, y: { $type: 'number', $value: 24 } }, /Reference type mismatch/],
  ['invalid dimension', { x: { $type: 'dimension', $value: { value: 24, unit: '%' } } }, /Dimensions require/],
  ['invalid color', { x: { $type: 'color', $value: { colorSpace: 'srgb', components: [2, 0, 0] } } }, /normalized sRGB/],
  ['inconsistent hex', { x: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0], hex: '#ffffff' } } }, /Color hex mismatch/],
  ['unsupported type', { x: { $type: 'unrecognized', $value: 1 } }, /Unsupported token type/],
  ['invalid duration', { x: { $type: 'duration', $value: { value: -1, unit: 'ms' } } }, /Durations require/],
  ['invalid easing', { x: { $type: 'cubicBezier', $value: [2, 0, 1, 1] } }, /Easing requires/],
  ['invalid stroke style', { x: { $type: 'strokeStyle', $value: 'invented' } }, /Unsupported named stroke/],
  ['mixed token and group', { x: { $type: 'number', $value: 1, child: { $type: 'number', $value: 2 } } }, /Tokens cannot contain child groups/],
  ['invalid token name', { 'Bad Name': { $type: 'number', $value: 1 } }, /Invalid token\/group name/],
  ['CSS variable collision', {
    'a-b': { c: { $type: 'number', $value: 1 } },
    a: { 'b-c': { $type: 'number', $value: 2 } },
  }, /CSS variable collision/],
  ['literal semantic value', { system: { size: { $type: 'dimension', $value: { value: 24, unit: 'px' } } } }, /system tokens must alias/],
  ['literal component value', { component: { size: { $type: 'number', $value: 1 } } }, /component tokens must alias/],
  ['component bypassing semantics', {
    reference: { value: { $type: 'number', $value: 1 } },
    component: { value: { $type: 'number', $value: '{reference.value}' } },
  }, /component tokens must alias system/],
  ['semantic coupling to source evidence', {
    reference: { source: { $extensions: meta({ scope: 'evidence' }), value: { $type: 'number', $value: 1 } } },
    system: { value: { $type: 'number', $value: '{reference.source.value}' } },
  }, /cannot depend on components or source evidence/],
  ['upward reference dependency', {
    reference: { a: { $type: 'number', $value: 1 }, b: { $type: 'number', $value: '{system.value}' } },
    system: { value: { $type: 'number', $value: '{reference.a}' } },
  }, /reference tokens cannot depend on higher layers/],
  ['missing catalog metadata', {
    $extensions: meta({ version: 1 }),
    reference: { value: { $type: 'number', $value: 1 } },
  }, /metadata are required/],
  ['fractional font weight', { weight: { $type: 'fontWeight', $value: 400.5 } }, /Invalid numeric font weight/],
  ['unknown status', { x: { $type: 'number', $value: 1, $extensions: meta({ status: 'draft' }) } }, /unknown token status/],
  ['placeholder above the reference layer', {
    system: { x: { $type: 'number', $value: '{reference.a}', $extensions: meta({ status: 'placeholder' }) } },
    reference: { a: { $type: 'number', $value: 1 } },
  }, /only reference tokens can be placeholders/],
];
invalidCases.forEach(([name, tokens, error]) => {
  test(`rejects ${name}`, (t) => {
    assert.throws(() => fixture(t, tokens).run(), error);
  });
});

test('catalog metadata validates category/type/property contracts', () => {
  const document = {
    $extensions: meta({ version: 1, scope: 'runtime' }),
    reference: {
      value: {
        $type: 'dimension',
        $value: { value: 24, unit: 'px' },
        $extensions: meta({ category: 'size', cssProperty: 'padding' }),
      },
    },
  };
  assert.throws(() => createDictionary(document), /invalid category\/type\/CSS-property contract/);
  document.reference.value.$extensions[metadataKey].cssProperty = 'font-size';
  assert.doesNotThrow(() => createDictionary(document));
});

test('catalog has all three layers and every requested token category', () => {
  const tokens = readTokens();
  assert.ok(tokens.reference && tokens.system && tokens.component);
  const expected = [
    'reference.color.brand', 'reference.color.neutral',
    'reference.typography.family', 'reference.typography.weight', 'reference.typography.size',
    'reference.typography.line-height', 'reference.typography.tracking',
    'reference.spacing', 'reference.size.container', 'reference.breakpoint', 'reference.shape.radius',
    'reference.border.width', 'reference.shadow', 'reference.opacity', 'reference.z-index',
    'reference.motion.duration',
    'system.color.brand.primary', 'system.color.brand.secondary', 'system.color.text.primary',
    'system.color.text.inverse', 'system.color.surface.default', 'system.typography.body',
    'system.typography.heading', 'system.spacing.inset', 'system.spacing.section', 'system.layout.container',
    'system.layout.breakpoint', 'system.shape.radius', 'system.border.width', 'system.elevation.shadow',
    'system.elevation.layer', 'system.opacity', 'system.motion.duration',
    'component.header', 'component.footer', 'component.button', 'component.cards',
    'component.columns', 'component.hero', 'component.form', 'component.sign-in',
  ];
  // No easing curve is declared anywhere in the CSS (transitions use the browser default),
  // so there is deliberately no easing token. Add one only when a CSS value needs it.
  expected.forEach((path) => {
    assert.ok(path.split('.').reduce((node, part) => node?.[part], tokens), `Missing category: ${path}`);
  });
});

test('system and component layers only alias; component tokens alias system roles only', () => {
  const { tokens } = createDictionary(readTokens());
  tokens.filter((token) => token.layer === 'system').forEach((token) => {
    assert.match(token.value, /^\{(reference|system)\./, token.path);
  });
  tokens.filter((token) => token.layer === 'component').forEach((token) => {
    assert.match(token.value, /^\{system\./, token.path);
  });
});

test('every alias chain ends at a reference token', () => {
  const { tokens, byPath } = createDictionary(readTokens());
  tokens.filter((token) => token.layer !== 'reference').forEach((token) => {
    let current = token;
    while (typeof current.value === 'string' && current.value.startsWith('{')) {
      current = byPath.get(current.value.slice(1, -1));
    }
    assert.equal(current.layer, 'reference', token.path);
  });
});

test('placeholder values are never emitted to CSS and pend all dependents', () => {
  const { tokens, byPath } = createDictionary(readTokens());
  const css = readFileSync(new URL('tokens.css', designDirectory), 'utf8');
  tokens.forEach((token) => {
    const placeholder = dependencyChain(token, byPath).some((path) => byPath.get(path).status === 'placeholder');
    assert.equal(token.pending, placeholder, token.path);
    assert.equal(css.includes(`${token.variable}:`), !placeholder, `${token.path} emitted state`);
  });
  tokens.filter((token) => token.status === 'placeholder')
    .forEach((token) => assert.equal(token.layer, 'reference', token.path));
});

test('an extracted reference value flows through system and component aliases', () => {
  const document = {
    $extensions: meta({ version: 1, scope: 'runtime' }),
    reference: {
      color: {
        $type: 'color',
        $extensions: meta({ category: 'brand', cssProperty: 'background-color' }),
        extracted: { $value: color('#123456') }, // synthetic test value
        pending: { $value: color('#000000'), $extensions: meta({ status: 'placeholder' }) },
      },
    },
    system: {
      color: {
        $type: 'color',
        $extensions: meta({ category: 'surface', cssProperty: 'background-color' }),
        a: { $value: '{reference.color.extracted}' },
        b: { $value: '{reference.color.pending}' },
      },
    },
    component: {
      card: {
        $type: 'color',
        $extensions: meta({ category: 'surface', cssProperty: 'background-color' }),
        a: { $value: '{system.color.a}' },
        b: { $value: '{system.color.b}' },
      },
    },
  };
  const { byPath } = createDictionary(document);
  assert.deepEqual(
    ['reference.color.extracted', 'system.color.a', 'component.card.a'].map((path) => byPath.get(path).pending),
    [false, false, false],
  );
  assert.deepEqual(
    ['reference.color.pending', 'system.color.b', 'component.card.b'].map((path) => byPath.get(path).pending),
    [true, true, true],
  );
  const css = generateCSS(document, rootScope);
  assert.ok(css.includes(`${cssPrefix}reference-color-extracted: #123456;`));
  assert.ok(css.includes(`${cssPrefix}system-color-a: var(${cssPrefix}reference-color-extracted);`));
  assert.ok(css.includes(`${cssPrefix}component-card-a: var(${cssPrefix}system-color-a);`));
  assert.ok(!css.includes('pending'));
  assert.ok(!css.includes('-b:'));
});

test('paired foreground roles propagate through aliases', () => {
  const { byPath } = createDictionary(readTokens());
  assert.equal(byPath.get('system.color.text.primary').pair, 'system.color.surface.default');
  assert.equal(byPath.get('component.footer.color').pair, 'system.color.surface.default');
  assert.equal(byPath.get('component.hero.heading-color').pair, 'system.color.surface.inverse');
  assert.equal(byPath.get('component.form.input.color').pair, 'system.color.surface.inverse');
  assert.equal(byPath.get('component.button.primary.foreground').pair, 'system.color.action.primary.background.default');
});

test('evidence-scope tokens are validated but never emitted', (t) => {
  const f = fixture(t, {
    $extensions: meta({ version: 1, scope: 'runtime' }),
    reference: {
      source: {
        $extensions: meta({ scope: 'evidence' }),
        measured: {
          $type: 'dimension',
          $value: { value: 17, unit: 'px' },
          $extensions: meta({ category: 'size', cssProperty: 'font-size' }),
        },
      },
      size: {
        $type: 'dimension',
        body: { $value: { value: 16, unit: 'px' }, $extensions: meta({ category: 'size', cssProperty: 'font-size' }) },
      },
    },
  });
  f.run();
  assert.doesNotMatch(f.read('tokens.css'), /measured/);
  assert.match(f.read('tokens.css'), /reference-size-body: 16px/);
});

test('theme overlays re-bind the full graph under their own class', (t) => {
  const base = {
    reference: {
      $type: 'color',
      a: { $value: color('#111111') },
      b: { $value: color('#222222') },
    },
    system: { text: { $type: 'color', primary: { $value: '{reference.a}' } } },
    component: { header: { $type: 'color', text: { $value: '{system.text.primary}' } } },
  };
  const theme = {
    $extensions: meta({ theme: 'theme-alt' }),
    system: { text: { $type: 'color', primary: { $value: '{reference.b}' } } },
  };
  const f = fixture(t, base, { 'alt.tokens.json': theme });
  f.run();
  const css = f.read('themes/alt.css');
  assert.ok(css.includes(':where(.theme-alt) {'));
  assert.match(css, new RegExp(`${cssPrefix}system-text-primary: var\\(${cssPrefix}reference-b\\)`));
  assert.match(css, new RegExp(`${cssPrefix}component-header-text: var\\(${cssPrefix}system-text-primary\\)`));
  f.run('--check');
  f.write('themes/alt.css', 'stale');
  assert.throws(() => f.run('--check'), /alt.css is stale/);
});

test('theme overlays cannot invent roles, override components or change types', () => {
  const base = readTokens();
  assert.throws(() => mergeTheme(base, { system: { invented: { $type: 'color', $value: '{reference.color.brand.1}' } } }), /existing system roles/);
  assert.throws(() => mergeTheme(base, { component: { header: { background: { $type: 'color', $value: '{system.color.surface.muted}' } } } }), /cannot target component tokens/);
  assert.throws(() => mergeTheme(base, { system: { color: { text: { primary: { $type: 'number', $value: 1 } } } } }), /Theme override type mismatch/);
});

test('a theme value replaces a base placeholder', () => {
  const base = {
    $extensions: meta({ version: 1, scope: 'runtime' }),
    reference: {
      color: {
        $type: 'color',
        $extensions: meta({ category: 'brand', cssProperty: 'background-color' }),
        accent: { $value: color('#000000'), $extensions: meta({ status: 'placeholder' }) },
      },
    },
    system: {
      color: {
        $type: 'color',
        $extensions: meta({ category: 'surface', cssProperty: 'background-color' }),
        accent: { $value: '{reference.color.accent}' },
      },
    },
  };
  assert.equal(createDictionary(base).byPath.get('system.color.accent').pending, true);
  const merged = mergeTheme(base, { reference: { color: { accent: { $type: 'color', $value: color('#abcdef') } } } });
  const { byPath } = createDictionary(merged);
  assert.equal(byPath.get('reference.color.accent').pending, false);
  assert.equal(serializeToken(byPath.get('system.color.accent'), byPath, { resolved: true }), '#abcdef');
});

test('a theme override re-binds the real system and component chain', () => {
  const merged = mergeTheme(readTokens(), {
    reference: { color: { brand: { orange: { $type: 'color', $value: color('#abcdef') } } } },
  });
  const { byPath } = createDictionary(merged);
  assert.equal(resolveToken(byPath.get('system.color.brand.primary'), byPath).hex, '#abcdef');
  assert.equal(resolveToken(byPath.get('component.button.primary.background.default'), byPath).hex, '#abcdef');
  assert.equal(resolveToken(byPath.get('system.color.brand.secondary'), byPath).hex, '#00b140');
});

test('multi-layer shadows preserve composite aliases and validate their child types', () => {
  const document = {
    ink: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.1 } },
    shadow: {
      $type: 'shadow',
      $value: [false, true].map((inset) => ({
        color: '{ink}',
        offsetX: { value: 0, unit: 'px' },
        offsetY: { value: 1, unit: 'px' },
        blur: { value: 2, unit: 'px' },
        spread: { value: 0, unit: 'px' },
        inset,
      })),
    },
  };
  const dictionary = createDictionary(document);
  const shadow = dictionary.byPath.get('shadow');
  assert.equal(resolveToken(shadow, dictionary.byPath).length, 2);
  assert.match(serializeToken(shadow, dictionary.byPath), new RegExp(`var\\(${cssPrefix}ink\\),.*var\\(${cssPrefix}ink\\) inset`));
  document.shadow.$value[0].blur = '{ink}';
  assert.throws(() => createDictionary(document), /Reference type mismatch/);
});

function cssFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

test('block and global styles only use declared token variables, with fallbacks while pending', () => {
  const { tokens } = createDictionary(readTokens());
  const byVariable = new Map(tokens.map((token) => [token.variable, token]));
  const root = fileURLToPath(new URL('../', import.meta.url));
  const files = [...cssFiles(join(root, 'blocks')), ...cssFiles(join(root, 'styles'))];
  const pattern = new RegExp(`var\\((${cssPrefix}[\\w-]+)\\s*(,)?`, 'g');
  files.forEach((file) => {
    [...readFileSync(file, 'utf8').matchAll(pattern)].forEach(([, variable, fallback]) => {
      const token = byVariable.get(variable);
      assert.ok(token, `${file}: undeclared ${variable}`);
      if (token.pending) assert.ok(fallback, `${file}: ${variable} is still a placeholder and needs a fallback`);
    });
  });
});

function allCSS() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  return [...cssFiles(join(root, 'blocks')), ...cssFiles(join(root, 'styles'))]
    .filter((file) => !file.endsWith('fonts.css'))
    .map((file) => ({ file, css: readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }));
}

test('no color literals remain in block or global CSS', () => {
  allCSS().forEach(({ file, css }) => {
    const literals = css.match(/#[0-9a-f]{3,8}\b|\brgba?\(/gi);
    assert.equal(literals, null, `${file} has hardcoded color(s): ${literals}`);
  });
});

test('every token is used: references by roles, roles by components or CSS', () => {
  const { tokens } = createDictionary(readTokens());
  const aliased = new Set(tokens.flatMap((token) => [...JSON.stringify(token.value).matchAll(/\{([^{}]+)\}/g)].map((m) => m[1])));
  const used = new Set(allCSS().flatMap(({ css }) => [...css.matchAll(/var\((--newport-[\w-]+)/g)].map((m) => m[1])));
  // Breakpoints document the literal media-query thresholds; CSS cannot read them.
  const documentationOnly = (token) => token.category === 'breakpoint';
  const unused = tokens.filter((token) => !documentationOnly(token)
    && !aliased.has(token.path) && !used.has(token.variable)).map((token) => token.path);
  assert.deepEqual(unused, [], `Unused tokens: ${unused.join(', ')}`);
});
