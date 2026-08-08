#!/usr/bin/env node
/**
 * port-prototype-css.mjs
 * ----------------------------------------------------------------------------
 * Ports the CSS out of purelane-homepage.html into per-section theme
 * stylesheets. This exists as a script rather than a hand-transcription so the
 * port is reproducible and reviewable: run it against the original prototype
 * and you get byte-identical output to what is committed.
 *
 * What it does, and why:
 *
 * 1. THE PROTOTYPE HAS TWO PALETTES. It ships two <style> blocks. The first
 *    (52 KB) is a dark "underwater" theme. The second (10 KB) is headed
 *    "VERSION 2 - BRAND COLOURS (light)" and unconditionally overrides the
 *    first for the ~127 selectors it redefines. The page therefore renders
 *    LIGHT. V1 still supplies all geometry, so neither block can be deleted.
 *    We concatenate them in source order, which reproduces the browser's
 *    cascade exactly, then drop what we do not use.
 *
 * 2. NAMESPACING. The prototype uses .card, .price, .badge and .tag, all of
 *    which are live component classes in Dawn's base.css. Every prototype
 *    class is rewritten to a pl- prefix so the two never collide.
 *
 * 3. TREE-SHAKING. Only the five in-scope sections are emitted. Rules that
 *    belong solely to bonus sections (ingredients, pillars, proof, range,
 *    categories, comparison table, voices, signup, footer) are dropped.
 *
 * 4. THE .p-* PRODUCT IMAGES ARE DROPPED. They are fourteen base64 SVG data
 *    URIs of flat placeholder rectangles - image slots standing in for product
 *    photography. In production those become real Shopify product media, so
 *    the data URIs (and ~19 KB of CSS) go away entirely.
 *
 * Usage: node tools/port-prototype-css.mjs <path-to-purelane-homepage.html>
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const PREFIX = 'pl-';

/** Classes that belong to each emitted stylesheet. */
const SECTIONS = {
  shared: [
    'glass', 'glass-2', 'btn', 'btn-primary', 'btn-ghost', 'btn-sm',
    'rv', 'rv-d1', 'rv-d2', 'rv-d3', 'rv-d4', 'rv-d5',
    'wrap', 'sec', 'sec-pad', 'panel-head', 'rule', 'kicker', 'lede',
    'body-s', 'd1', 'd2', 'd3', 'd4', 'lime', 'st', 'in', 'on',
  ],
  hero: [
    'hero', 'hero-grid', 'hero-copy', 'hero-prod', 'hero-cta', 'badges',
    'badge', 'bi', 'badgestrip', 'hstage', 'hslide', 'hs1', 'hs2', 'hs3',
    'hp', 'ptag', 'hdots', 'lbl', 'val', 'cut',
  ],
  'product-grid': ['shelf', 'card', 'shot', 'rate', 'pr', 'pill'],
  combos: [
    'comborail', 'combo', 'hero-combo', 'tray', 'save', 'flag', 'stack',
    'it', 'plus', 'cnt', 'inc', 'prow', 'fine', 'swipecue', 'tile',
  ],
  bundles: ['tiers', 'tier', 'tierpix', 'qty', 'price', 'best', 'tag', 'five'],
  reviews: ['revband', 'revhead', 'agg', 'revrail', 'revtrack', 'rcard', 'who'],
  backdrop: [
    'scenes', 'scene', 's1', 's2', 's3', 's4', 'water', 'wl', 'wl-a', 'wl-b',
    'wl-c', 'wl-s', 'bub', 'sv', 'vig', 'grain',
  ],
};

/** Classes owned by bonus sections. Any rule mentioning one is dropped. */
const OUT_OF_SCOPE = new Set([
  'acc', 'amt', 'cmp', 'crow', 'crumb', 'gal-main', 'gal-tag', 'gp', 'ing',
  'ing-i', 'ins', 'meter', 'pin', 'pinmsg', 'pillar', 'pillars', 'proof',
  'proof-l', 'proof-stats', 'range', 'range-head', 'rangerow', 'rbar',
  'reassure', 'rot', 'rscore', 'signup', 'stat', 'stats', 'striphint',
  'stripwrap', 'thumb', 'trust', 'trust-i', 'vb', 'voice', 'voices', 'vopt',
  'wb', 'wb-i', 'cat', 'cats', 'ph', 'fbot', 'fcol', 'fgrid', 'frame', 'cap',
  'dots', 'dot', 'ring', 'art', 'pi', 'ci', 'n1', 'n2', 'tx', 'use', 'yes',
  'no', 'us', 'win', 'inner', 'ticker', 'track', 'navpill', 'nav', 'navtools',
  'brand', 'mark', 'txt', 'ico', 'burger', 'hide-s', 'rail', 'railnote',
  'sticky', 'stickybuy', 'sp',
]);

/**
 * `.p-tap`, `.p-kitchen` and friends bind a base64 data URI to an element via
 * background-image. Those go away entirely - real product media replaces them.
 *
 * `.pimg` itself is NOT dropped: descendant rules like `.stack .it .pimg`
 * carry the sizing and drop-shadows that make the thumbnails the right size,
 * and that geometry is part of the design. Only the bare `.pimg` rule, which
 * is pure background-image plumbing, is replaced (see IMG_COMPAT below).
 */
const IS_PLACEHOLDER_ART = (cls) => /^p-[a-z0-9]+$/.test(cls);

/**
 * Selectors that must change because the production markup uses a different
 * element than the prototype did. Applied after namespacing.
 *
 * Headings: the prototype hardcoded the rank of every card heading, giving an
 * h1 -> h5 jump and three different ranks for the same kind of card. Rank is
 * now a section setting, so the CSS keys off a class instead of a tag.
 *
 * Images: `.shot svg` styled the inline product illustration. Product art is
 * now a real <img> inside a .pl-pimg wrapper, so the height moves to the
 * wrapper and the image fits itself into it.
 */
const SELECTOR_FIXUPS = new Map([
  ['.pl-card h4', '.pl-card .pl-card__title'],
  ['.pl-card .pl-shot svg', '.pl-card .pl-shot .pl-pimg'],
  ['.pl-shot svg', '.pl-shot .pl-pimg'],
  ['.pl-combo .pl-body h3', '.pl-combo .pl-combo__title'],
  ['.pl-rcard h5', '.pl-rcard__title'],
  ['.pl-hero h1', '.pl-hero__title'],
]);

/**
 * Replaces the prototype's `.pimg { background-* }` plumbing. The wrapper keeps
 * whatever height the ported rules give it; the image sizes itself inside,
 * reproducing `background-size:contain` + `background-position:center bottom`.
 */
const IMG_COMPAT = `
/* ---------------------------------------------------------------------------
 * Product media compatibility.
 *
 * In the prototype .pimg was an empty <span> with a base64 SVG as its
 * background-image. Here it wraps a real <img>. These rules make an <img>
 * behave the way that background did - contained, bottom-aligned, centred -
 * so every ported height and drop-shadow rule still lands correctly.
 * ------------------------------------------------------------------------- */
.pl-pimg{display:block;flex:0 0 auto;position:relative}
.pl-pimg > img,
.pl-pimg > svg,
.pl-pimg .pl-media-placeholder,
.pl-hp > img,
.pl-hp > svg,
.pl-hp .pl-media-placeholder{
  display:block;
  height:100%;
  width:auto;
  max-width:100%;
  margin-inline:auto;
  object-fit:contain;
  object-position:center bottom;
}
/* No-image products keep the same box so the grid never reflows. */
.pl-media-placeholder{display:grid;place-items:center;width:100%;height:100%;opacity:.42}
.pl-media-placeholder__svg{width:100%;height:100%;object-fit:contain}

/* ---------------------------------------------------------------------------
 * Add-to-cart forms.
 *
 * The prototype's "Add to cart" was a bare <button> with no form around it.
 * A real one has to POST to /cart/add, which introduces a <form> between the
 * card and its button. These rules keep that wrapper from disturbing the
 * layout the ported rules describe.
 * ------------------------------------------------------------------------- */
.pl-card__form,
.pl-combo__form{display:contents}

/* A disabled control still has to read as unavailable, not just look flat. */
.pl-btn[disabled]{opacity:.55;cursor:not-allowed}
.pl-btn[disabled]:hover{transform:none}

/* Long product titles must wrap rather than spill out of the card. */
.pl-card__title{overflow-wrap:anywhere;hyphens:auto}

/* Empty-state hint shown when no collection is selected yet. */
.pl-grid-empty{margin:16px auto 0;text-align:center}

/* The prototype carried this as an inline style="margin-top:12px" on each
 * panel heading. Same value, expressed once in CSS instead of three times in
 * markup. */
.pl-panel-head .pl-d2{margin-top:12px}
`;

/** Per-stylesheet additions appended after the ported rules. */
const ADDITIONS = {
  reviews: `
/* ---------------------------------------------------------------------------
 * Reduced motion.
 *
 * The global reduced-motion rule collapses every animation to 0.01ms. For a
 * marquee that is wrong: instead of stopping, it teleports to its end state
 * (translate3d(-50%)) and leaves the rail scrolled halfway with the duplicate
 * track showing. The animation has to be removed outright, and the rail made
 * scrollable so the reviews stay reachable.
 * ------------------------------------------------------------------------- */
@media(prefers-reduced-motion:reduce){
  .pl-revtrack{animation:none!important;width:auto}
  .pl-revrail{overflow-x:auto;-webkit-mask-image:none;mask-image:none}
  /* The duplicated half exists only to make the loop seamless. With no loop
   * it is redundant, and it is aria-hidden, so hide it visually too. */
  .pl-revtrack [aria-hidden="true"].pl-rcard{display:none}
}

/* A keyboard user must be able to reach the rail itself, since its content
 * overflows. Focusing it pauses the marquee via :focus-within above. */
.pl-revrail:focus-visible{outline:2px solid var(--pl-accent);outline-offset:3px}
`,
};

const KEYFRAMES_IN_SCOPE = new Set([
  'drift-a', 'drift-b', 'shaft-sway', 'surface', 'rise', 'marq',
]);

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/** Split a CSS string into top-level [selector, body] pairs, brace-aware. */
function splitRules(css) {
  const out = [];
  let i = 0;
  const n = css.length;
  while (i < n) {
    while (i < n && /\s/.test(css[i])) i++;
    if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i);
      i = end === -1 ? n : end + 2;
      continue;
    }
    const open = css.indexOf('{', i);
    if (open === -1) break;
    const selector = css.slice(i, open).trim();
    let depth = 1;
    let k = open + 1;
    while (k < n && depth > 0) {
      if (css[k] === '{') depth++;
      else if (css[k] === '}') depth--;
      k++;
    }
    out.push([selector, css.slice(open + 1, k - 1)]);
    i = k;
  }
  return out;
}

/** Flatten to a list of { media, selector, body } in source order. */
function flatten(rules, media = null, acc = []) {
  for (const [selector, body] of rules) {
    if (selector.startsWith('@media')) {
      flatten(splitRules(body), selector, acc);
    } else if (selector.startsWith('@keyframes')) {
      acc.push({ media: null, selector, body, keyframes: true });
    } else if (selector.startsWith('@')) {
      acc.push({ media, selector, body, atRule: true });
    } else {
      acc.push({ media, selector, body });
    }
  }
  return acc;
}

// ---------------------------------------------------------------------------
// Namespacing
// ---------------------------------------------------------------------------

const classesIn = (selector) =>
  [...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]);

/** Rewrite every class token in a selector to its pl- prefixed form. */
function namespaceSelector(selector) {
  return selector.replace(/\.(-?[_a-zA-Z][\w-]*)/g, (_, cls) => `.${PREFIX}${cls}`);
}

/**
 * Rewrite CSS custom properties. The prototype uses generic names (--ink,
 * --accent, --r, --ease) that would sit in the same :root as Dawn's own
 * variables, so every one is prefixed. Applies to both definitions and
 * var() references.
 */
function namespaceVars(text) {
  return text
    .replace(/--([a-zA-Z][\w-]*)\s*:/g, (m, name) =>
      name.startsWith(PREFIX) ? m : `--${PREFIX}${name}:`
    )
    .replace(/var\(\s*--([a-zA-Z][\w-]*)/g, (m, name) =>
      name.startsWith(PREFIX) ? m : `var(--${PREFIX}${name}`
    );
}

/** Rewrite animation names inside a declaration body. */
function namespaceBody(body) {
  let out = namespaceVars(body);
  for (const name of KEYFRAMES_IN_SCOPE) {
    out = out.replace(
      new RegExp(`(animation\\s*:[^;}]*?)\\b${name}\\b`, 'g'),
      (_, head) => `${head}${PREFIX}${name}`
    );
    out = out.replace(
      new RegExp(`(animation-name\\s*:\\s*)${name}\\b`, 'g'),
      (_, head) => `${head}${PREFIX}${name}`
    );
  }
  return out.trim();
}

// ---------------------------------------------------------------------------
// Bucketing
// ---------------------------------------------------------------------------

const CLASS_TO_SECTION = new Map();
for (const [section, classes] of Object.entries(SECTIONS)) {
  for (const cls of classes) {
    if (!CLASS_TO_SECTION.has(cls)) CLASS_TO_SECTION.set(cls, section);
  }
}

function bucketFor(selector) {
  // The bare `.pimg` rule is background-image plumbing for the data URIs.
  // IMG_COMPAT replaces it. Descendant `.pimg` rules are kept.
  if (selector.trim() === '.pimg') return null;

  const classes = classesIn(selector);
  if (classes.some((c) => OUT_OF_SCOPE.has(c))) return null;
  if (classes.some(IS_PLACEHOLDER_ART)) return null;

  const hits = classes.map((c) => CLASS_TO_SECTION.get(c)).filter(Boolean);
  if (hits.length === 0) return null;

  // A rule like `.combo .save` belongs to combos, not to shared, so a
  // section-specific bucket always beats `shared`.
  const specific = hits.find((h) => h !== 'shared' && h !== 'backdrop');
  return specific || hits[0];
}

// ---------------------------------------------------------------------------
// Emit
// ---------------------------------------------------------------------------

function render(entries, title) {
  const lines = [
    '/*',
    ` * ${title}`,
    ' *',
    ' * Ported from purelane-homepage.html by tools/port-prototype-css.mjs.',
    ' * Do not hand-edit: re-run the tool instead. Geometry, type and colour are',
    ' * carried over verbatim so the rendered output matches the prototype.',
    ' */',
    '',
  ];
  let currentMedia = null;
  let open = false;

  for (const entry of entries) {
    if (entry.keyframes) {
      if (open) {
        lines.push('}', '');
        open = false;
        currentMedia = null;
      }
      const name = entry.selector.replace(/@keyframes\s+/, '').trim();
      lines.push(`@keyframes ${PREFIX}${name}{${entry.body.trim()}}`, '');
      continue;
    }
    if (entry.media !== currentMedia) {
      if (open) {
        lines.push('}', '');
        open = false;
      }
      currentMedia = entry.media;
      if (currentMedia) {
        lines.push(`${currentMedia}{`);
        open = true;
      }
    }
    const indent = open ? '  ' : '';
    let selector = namespaceSelector(entry.selector);
    if (SELECTOR_FIXUPS.has(selector)) selector = SELECTOR_FIXUPS.get(selector);
    const body = namespaceBody(entry.body);
    lines.push(`${indent}${selector}{${body}}`);
  }
  if (open) lines.push('}');
  lines.push('');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const source = process.argv[2];
if (!source) {
  console.error('usage: node tools/port-prototype-css.mjs <purelane-homepage.html>');
  process.exit(1);
}

const html = fs.readFileSync(source, 'utf8');
const styleBlocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
if (styleBlocks.length !== 2) {
  console.error(`expected 2 <style> blocks in the prototype, found ${styleBlocks.length}`);
  process.exit(1);
}

// Source order across both blocks is what produces the light palette.
const entries = flatten(splitRules(styleBlocks.join('\n')));

const buckets = Object.fromEntries(Object.keys(SECTIONS).map((k) => [k, []]));
const keyframes = [];
let dropped = 0;

for (const entry of entries) {
  if (entry.keyframes) {
    const name = entry.selector.replace(/@keyframes\s+/, '').trim();
    if (KEYFRAMES_IN_SCOPE.has(name)) keyframes.push(entry);
    else dropped++;
    continue;
  }
  if (entry.atRule) continue;

  // A comma-joined selector may span buckets; split and route each part.
  for (const part of entry.selector.split(',').map((s) => s.trim()).filter(Boolean)) {
    const bucket = bucketFor(part);
    if (!bucket) {
      dropped++;
      continue;
    }
    buckets[bucket].push({ ...entry, selector: part });
  }
}

// Backdrop keyframes travel with the backdrop stylesheet; marq with reviews.
buckets.backdrop.unshift(...keyframes.filter((k) => k.selector.includes('marq') === false));
buckets.reviews.push(...keyframes.filter((k) => k.selector.includes('marq')));

// --- tokens -----------------------------------------------------------------
// :root carries no class, so it never lands in a bucket. Collect both blocks'
// token sets in source order (V2's light palette lands second and wins) and
// emit them alongside a scoped base. The base is deliberately NOT a copy of the
// prototype's global reset: `* { margin: 0 }` and `body { background: ... }`
// would trample Dawn. Everything is scoped to .pl-scope, which each section
// carries on its root element.
/**
 * Split a declaration body on top-level semicolons only. A naive split
 * corrupts `url("data:image/svg+xml;base64,...")`, which is exactly what the
 * art tokens contain.
 */
function splitDeclarations(body) {
  const out = [];
  let depth = 0;
  let quote = null;
  let buf = '';
  for (const ch of body) {
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) {
      if (buf.trim()) out.push(buf.trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

// The prototype declares its tokens across three :root blocks: V1's palette,
// a block of fourteen base64 placeholder-art URIs, and V2's light palette.
// The art tokens are dropped - those slots become real Shopify product media.
const allRoots = entries
  .filter((e) => !e.keyframes && !e.atRule && e.selector.trim() === ':root')
  .map((e) => ({
    media: e.media,
    decls: splitDeclarations(namespaceVars(e.body)).filter(
      (d) => !/^--pl-p-[a-z0-9]+\s*:/.test(d)
    ),
  }))
  .filter((entry) => entry.decls.length > 0);

const rootBlocks = allRoots.filter((r) => !r.media).map((r) => r.decls);

/**
 * Token overrides inside a media query. The prototype drops --sec-y from 34px
 * to 22px below 760px, which is the entire mobile vertical rhythm - dropping
 * it silently added 12px to every section gap on a phone.
 */
const responsiveRoots = allRoots.filter((r) => r.media);

const renderRoot = (decls) => decls.map((d) => `  ${d};`).join('\n');

const tokensCss = `/*
 * Purelane - design tokens and scoped base
 *
 * Generated by tools/port-prototype-css.mjs. Two token sets are emitted in the
 * prototype's own source order: the V1 dark palette first, then the V2 light
 * palette that overrides it. The prototype renders light because of that
 * second block; both are kept so the cascade matches the original exactly.
 *
 * Every custom property is pl- prefixed, and the base styles are scoped to
 * .pl-scope rather than to html/body, so nothing here can reach Dawn.
 */

/* V1 - original dark palette (superseded, kept for cascade fidelity) */
:root{
${renderRoot(rootBlocks[0] || [])}
}

/* V2 - "BRAND COLOURS (light)". This is what actually renders. */
:root{
${renderRoot(rootBlocks[1] || [])}
}

${responsiveRoots
  .map((r) => `${r.media}{\n  :root{\n  ${renderRoot(r.decls)}\n  }\n}`)
  .join('\n')}

/*
 * Production override: text contrast.
 *
 * --pl-paper-3 is the prototype's muted ink, rgba(36,26,61,.56). On the light
 * ground that resolves to #847f92, which is 3.87:1 against white - below the
 * 4.5:1 WCAG AA minimum for body-size text. It is not a marginal case either:
 * the token is used for every section eyebrow, the swipe hint, the combo fine
 * print, the product count and every strikethrough compare-at price, so the
 * entire secondary layer of the page fails.
 *
 * The alpha is raised to .64, which resolves to #6e6a80 at 5.0:1. That is the
 * smallest change that clears AA with headroom, and at this size the visual
 * difference is a shade - the design's intent, a quieter grey-violet, is
 * unchanged.
 *
 * This is the one colour deviation from the prototype. See
 * docs/PROTOTYPE-AUDIT.md.
 */
:root{
  --pl-paper-3:rgba(36,26,61,.64);
}

/*
 * Section spacing.
 *
 * The prototype's --sec-y is 34px, dropping to 22px below 760px. Here the
 * merchant can also set it per section, which arrives as an inline
 * --pl-section-spacing. An inline style beats a media query, so writing the
 * setting straight into --pl-sec-y would silently discard the mobile
 * tightening. Deriving it instead keeps both: the merchant's value on desktop,
 * scaled by the prototype's own 34px -> 22px ratio on mobile. Written as a
 * 22/34 multiplication rather than a rounded 0.647 so the default resolves to
 * exactly 22px instead of 21.998px.
 */
.${PREFIX}scope{--${PREFIX}sec-y:var(--${PREFIX}section-spacing,34px)}
@media(max-width:760px){
  .${PREFIX}scope{--${PREFIX}sec-y:calc(var(--${PREFIX}section-spacing,34px) * 22 / 34)}
}

/*
 * Scoped base. Applied to the section root, never to body, so Dawn's own
 * typography, resets and colours are untouched outside Purelane sections.
 *
 * Everything below is wrapped in :where() so it contributes ZERO specificity.
 * The prototype's resets were bare element selectors - \`a { color: inherit }\`
 * at 0-0-1 - which any component class beat. Naively rewriting those as
 * \`.pl-scope a\` raises them to 0-1-1 and they start winning instead: the
 * first version of this file made every primary button inherit the body ink
 * rather than its own colour. :where() keeps the reset behaviour without the
 * specificity.
 */
:where(.${PREFIX}scope){
  font-family:'Inter',system-ui,-apple-system,sans-serif;
  color:var(--${PREFIX}paper);
  line-height:1.62;
  -webkit-font-smoothing:antialiased;
  position:relative;
  z-index:2;
}
:where(.${PREFIX}scope) *,
:where(.${PREFIX}scope) *::before,
:where(.${PREFIX}scope) *::after{box-sizing:border-box;margin:0;padding:0}
:where(.${PREFIX}scope) :where(img,svg){display:block;max-width:100%}
:where(.${PREFIX}scope) :where(a){color:inherit;text-decoration:none}
:where(.${PREFIX}scope) :where(button){font-family:inherit;cursor:pointer;border:none;background:none;color:inherit}
:where(.${PREFIX}scope) :where(ul){list-style:none}
.${PREFIX}scope :focus-visible{outline:2px solid var(--${PREFIX}accent);outline-offset:3px;border-radius:6px}

/*
 * Custom elements are display:inline until told otherwise. The prototype used
 * plain divs here, so without this the stage, the section wrapper and the
 * parallax host all collapse to inline boxes and the layout shifts.
 */
purelane-section,
purelane-backdrop,
purelane-hero-parallax,
purelane-hero-stage{display:block}

@media(prefers-reduced-motion:reduce){
  .${PREFIX}scope *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}
}
`;
fs.writeFileSync(path.join(ROOT, 'assets', 'purelane-tokens.css'), tokensCss);
console.log(
  `${'purelane-tokens.css'.padEnd(38)} ${rootBlocks.length.toString().padStart(4)} roots  ${Buffer.byteLength(tokensCss).toLocaleString().padStart(8)} B`
);

const TITLES = {
  shared: 'Purelane - shared primitives (glass, buttons, type scale, reveal)',
  hero: 'Purelane - hero section',
  'product-grid': 'Purelane - product grid section',
  combos: 'Purelane - best-selling combos section',
  bundles: 'Purelane - bundles section',
  reviews: 'Purelane - reviews rail section',
  backdrop: 'Purelane - scene backdrop (fixed water stage)',
};

const OUT_NAMES = {
  shared: 'purelane-shared.css',
  hero: 'section-purelane-hero.css',
  'product-grid': 'section-purelane-product-grid.css',
  combos: 'section-purelane-combos.css',
  bundles: 'section-purelane-bundles.css',
  reviews: 'section-purelane-reviews.css',
  backdrop: 'section-purelane-backdrop.css',
};

let total = 0;
for (const [bucket, list] of Object.entries(buckets)) {
  let css = render(list, TITLES[bucket]);
  if (bucket === 'shared') css += IMG_COMPAT;
  if (ADDITIONS[bucket]) css += ADDITIONS[bucket];
  const out = path.join(ROOT, 'assets', OUT_NAMES[bucket]);
  fs.writeFileSync(out, css);
  total += Buffer.byteLength(css);
  console.log(`${OUT_NAMES[bucket].padEnd(38)} ${list.length.toString().padStart(4)} rules  ${Buffer.byteLength(css).toLocaleString().padStart(8)} B`);
}

const originalBytes = styleBlocks.reduce((n, b) => n + Buffer.byteLength(b), 0);
console.log(
  `\nprototype CSS ${originalBytes.toLocaleString()} B -> ported ${total.toLocaleString()} B ` +
    `(${Math.round((1 - total / originalBytes) * 100)}% smaller; ${dropped} out-of-scope rules dropped)`
);
