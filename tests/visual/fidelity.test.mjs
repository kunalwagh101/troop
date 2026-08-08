/**
 * Visual fidelity: computed styles, in a real browser.
 *
 * "Pixel accurate" needs to be an assertion, not a claim. A whole-page pixel
 * diff will not do it here - the prototype is hardcoded to specific products
 * and copy, while the built sections render whatever the store contains, so
 * the two will never be bit-identical and a diff would be noise.
 *
 * What IS comparable, and is what actually determines whether the design was
 * reproduced, is the computed style of each component. Chromium loads the
 * prototype and the built sections side by side, and for a mapped set of
 * component selectors every declared property is compared. If the port changed
 * a padding, a radius, a colour or a font size, this fails and names the
 * property.
 *
 * Run at three widths, including the 375px the brief calls out.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { launch } from './browser.mjs';
import { buildHarness, PROTOTYPE } from './harness.mjs';

const VIEWPORTS = [
  { name: '375 mobile', width: 375, height: 800 },
  { name: '768 tablet', width: 768, height: 1000 },
  { name: '1440 desktop', width: 1440, height: 900 },
];

/**
 * prototype selector -> built selector.
 *
 * Only components that exist in both. The first match of each is compared.
 */
const PAIRS = [
  // Scoped to the owning section on both sides. A bare `.glass` would match
  // the prototype's nav pill and the built theme's first card - same class,
  // different component, guaranteed mismatch.
  ['#shop .panel-head .kicker', '.purelane-grid-section .pl-kicker'],
  ['#shop .panel-head .d2', '.purelane-grid-section .pl-d2'],
  ['#shop .wrap', '.purelane-grid-section .pl-wrap'],
  ['#shop .shelf', '.pl-shelf'],
  ['#shop .card', '.pl-card'],
  ['#shop .card .shot', '.pl-card .pl-shot'],
  ['#shop .card .pill', '.pl-card .pl-pill'],
  ['#shop .card .rate', '.pl-card .pl-rate'],
  ['#shop .card .pr strong', '.pl-card .pl-pr strong'],
  ['#shop .card .btn', '.pl-card .pl-btn'],

  ['#combos .comborail', '.pl-comborail'],
  ['#combos .combo', '.pl-combo'],
  ['#combos .combo .tray', '.pl-combo .pl-tray'],
  ['#combos .combo .save', '.pl-combo .pl-save'],
  ['#combos .combo .flag', '.pl-combo .pl-flag'],
  ['#combos .combo .prow strong', '.pl-combo .pl-prow strong'],
  ['#combos .combo .fine', '.pl-combo .pl-fine'],
  ['#combos .stack', '.pl-stack'],
  ['#combos .swipecue', '.pl-swipecue'],

  ['#bundles .tiers', '.pl-tiers'],
  ['#bundles .tier', '.pl-tier'],
  ['#bundles .tier .tag', '.pl-tier .pl-tag'],
  ['#bundles .tier .qty', '.pl-tier .pl-qty'],
  ['#bundles .tier .price', '.pl-tier .pl-price'],
  ['#bundles .tierpix', '.pl-tierpix'],
  ['#bundles .tier li', '.pl-tier li'],

  ['#reviews .revrail', '.pl-revrail'],
  ['#reviews .revtrack', '.pl-revtrack'],
  ['#reviews .rcard', '.pl-rcard'],
  ['#reviews .revhead .agg', '.pl-revhead .pl-agg'],

  ['.hero', '.pl-hero'],
  ['.hero-copy', '.pl-hero-copy'],
  ['.hero .d1', '.pl-hero__title'],
  ['.hero-cta .btn-primary', '.pl-hero-cta .pl-btn-primary'],
  ['.hero-cta .btn-ghost', '.pl-hero-cta .pl-btn-ghost'],
  ['.hstage', '.pl-hstage'],
  ['.ptag', '.pl-ptag'],
  ['.hdots button', '.pl-hdots button'],
  ['.badges', '.pl-badges'],
  ['.badgestrip', '.pl-badgestrip'],
];

/** The properties that determine whether this looks like the design. */
const PROPERTIES = [
  'color',
  'background-color',
  'background-image',
  'font-family',
  'font-size',
  'font-weight',
  'letter-spacing',
  'line-height',
  'text-transform',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-bottom',
  'border-top-width',
  'border-bottom-width',
  'border-top-left-radius',
  'border-bottom-right-radius',
  'border-top-color',
  'box-shadow',
  'display',
  'flex-direction',
  'justify-content',
  'align-items',
  'gap',
  'grid-template-columns',
  'overflow-x',
  'position',
  'backdrop-filter',
  'opacity',
];

/**
 * Deliberate, documented departures from the prototype.
 *
 * The brief asks for the visual output to be reproduced exactly, and also says
 * that where the underlying CSS is wrong for production it should be fixed and
 * reported. This list is that report, in executable form: each entry is a
 * specific value substitution that the build makes on purpose. Anything not
 * listed here is a regression and fails.
 *
 * See docs/PROTOTYPE-AUDIT.md for the full reasoning.
 */
const DEVIATIONS = [
  {
    from: 'rgba(36, 26, 61, 0.56)',
    to: 'rgba(36, 26, 61, 0.64)',
    reason:
      'The prototype\'s muted ink resolves to #847f92 on white, 3.87:1, below the 4.5:1 WCAG AA minimum. Raised to .64 (5.0:1), the smallest change that clears AA.',
  },
];

const isKnownDeviation = (expectedValue, actualValue) =>
  DEVIATIONS.some((d) => d.from === expectedValue && d.to === actualValue);

/**
 * Properties whose value legitimately depends on the box it is measured in.
 * A grid's template columns resolve to pixel widths, and the two pages have
 * different container widths, so those are compared structurally instead.
 */
const TRACK_COUNT_ONLY = new Set(['grid-template-columns']);


/**
 * Reveal elements start at opacity 0 with a ~1s transition. Adding the class
 * and measuring immediately reads a mid-transition frame, so animation and
 * transition are disabled outright before anything is measured.
 */
const FREEZE_CSS = `*,*::before,*::after{
  transition:none!important;
  animation:none!important;
}`;

async function freeze(page, revealSelector, revealedClass) {
  await page.addStyleTag({ content: FREEZE_CSS });
  await page.evaluate(
    ([selector, cls]) =>
      document.querySelectorAll(selector).forEach((el) => el.classList.add(cls)),
    [revealSelector, revealedClass]
  );
}

let browser;
let harnessFile;

beforeAll(async () => {
  harnessFile = await buildHarness();
  browser = await launch();
}, 120000);

afterAll(async () => {
  await browser?.close();
});

async function computedFor(page, selectorList, properties) {
  return page.evaluate(
    ([selectors, props]) => {
      const out = {};
      for (const selector of selectors) {
        const el = document.querySelector(selector);
        if (!el) {
          out[selector] = null;
          continue;
        }
        const style = getComputedStyle(el);
        const values = {};
        for (const prop of props) values[prop] = style.getPropertyValue(prop);
        out[selector] = values;
      }
      return out;
    },
    [selectorList, properties]
  );
}

describe.each(VIEWPORTS)('computed styles at $name', ({ width, height }) => {
  let expected;
  let actual;
  let missing;

  beforeAll(async () => {
    const context = await browser.newContext({ viewport: { width, height } });

    const protoPage = await context.newPage();
    await protoPage.goto(`file://${PROTOTYPE}`, { waitUntil: 'load' });
    await freeze(protoPage, '.rv', 'in');
    expected = await computedFor(protoPage, PAIRS.map((p) => p[0]), PROPERTIES);

    const builtPage = await context.newPage();
    await builtPage.goto(`file://${harnessFile}`, { waitUntil: 'load' });
    await freeze(builtPage, '.pl-rv', 'pl-in');
    actual = await computedFor(builtPage, PAIRS.map((p) => p[1]), PROPERTIES);

    missing = PAIRS.filter(([proto, built]) => !expected[proto] || !actual[built]);

    await context.close();
  }, 120000);

  it('finds every mapped component in both documents', () => {
    const report = missing.map(
      ([proto, built]) =>
        `${!expected[proto] ? `prototype missing ${proto}` : ''}${
          !actual[built] ? `built missing ${built}` : ''
        }`
    );
    expect(report).toEqual([]);
  });

  it('reproduces the prototype computed styles', () => {
    const differences = [];

    for (const [proto, built] of PAIRS) {
      const a = expected[proto];
      const b = actual[built];
      if (!a || !b) continue;

      for (const prop of PROPERTIES) {
        let left = a[prop];
        let right = b[prop];
        if (left === right) continue;
        if (isKnownDeviation(left, right)) continue;

        if (TRACK_COUNT_ONLY.has(prop)) {
          // Compare the number of tracks, not their resolved pixel widths.
          const tracks = (v) => (v === 'none' ? 0 : v.trim().split(/\s+/).length);
          if (tracks(left) === tracks(right)) continue;
          left = `${tracks(left)} tracks`;
          right = `${tracks(right)} tracks`;
        }

        differences.push(`${built} { ${prop}: ${right} }  expected: ${left}`);
      }
    }

    expect(differences).toEqual([]);
  });

  it('applies the documented contrast fix rather than the prototype value', () => {
    // The deviation allowance above would also pass if the build simply
    // matched the prototype. This asserts the fix is genuinely in place.
    const kicker = actual['.purelane-grid-section .pl-kicker'];
    expect(kicker.color).toBe('rgba(36, 26, 61, 0.64)');
    expect(expected['#shop .panel-head .kicker'].color).toBe('rgba(36, 26, 61, 0.56)');
  });
});
