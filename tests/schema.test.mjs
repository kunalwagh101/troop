/**
 * Schema and integrity tests.
 *
 * A broken {% schema %} does not fail loudly - Shopify drops the section from
 * the editor's picker and the merchant simply cannot find it. These checks
 * catch that before a deploy, along with the two other classes of silent
 * breakage: an asset reference that points at a file which is not there, and a
 * class name that collides with Dawn.
 */

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { readSchema } from './support/fixtures.mjs';
import { THEME_ROOT } from './support/shopify.mjs';

const SECTIONS = fs
  .readdirSync(path.join(THEME_ROOT, 'sections'))
  .filter((f) => f.startsWith('purelane-') && f.endsWith('.liquid'))
  .map((f) => f.replace(/\.liquid$/, ''));

const SNIPPETS = fs
  .readdirSync(path.join(THEME_ROOT, 'snippets'))
  .filter((f) => f.startsWith('purelane-') && f.endsWith('.liquid'));

const readSection = (name) =>
  fs.readFileSync(path.join(THEME_ROOT, 'sections', `${name}.liquid`), 'utf8');

/** Setting types Shopify accepts in a section schema. */
const VALID_SETTING_TYPES = new Set([
  'text', 'textarea', 'richtext', 'inline_richtext', 'html', 'liquid',
  'number', 'range', 'checkbox', 'radio', 'select', 'color', 'color_scheme',
  'color_background', 'font_picker', 'image_picker', 'video', 'video_url',
  'url', 'product', 'product_list', 'collection', 'collection_list', 'blog',
  'page', 'article', 'link_list', 'metaobject', 'metaobject_list',
  'header', 'paragraph', 'text_alignment', 'style.layout_panel',
]);

it('finds the five in-scope sections plus the backdrop', () => {
  expect(SECTIONS.sort()).toEqual([
    'purelane-backdrop',
    'purelane-bundles',
    'purelane-combos',
    'purelane-hero',
    'purelane-product-grid',
    'purelane-reviews',
  ]);
});

describe.each(SECTIONS)('%s schema', (name) => {
  const schema = readSchema(name);

  it('is valid JSON with a name and a preset', () => {
    expect(schema.name).toBeTruthy();
    expect(schema.name.length).toBeLessThanOrEqual(25); // Shopify's limit
    expect(schema.presets?.length).toBeGreaterThan(0);
  });

  it('uses only valid setting types', () => {
    const check = (settings, where) => {
      for (const setting of settings ?? []) {
        expect(VALID_SETTING_TYPES.has(setting.type), `${where}: bad type "${setting.type}"`).toBe(true);
      }
    };
    check(schema.settings, 'section');
    for (const block of schema.blocks ?? []) check(block.settings, `block ${block.type}`);
  });

  it('has unique setting ids', () => {
    const ids = (schema.settings ?? []).filter((s) => s.id).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const block of schema.blocks ?? []) {
      const blockIds = (block.settings ?? []).filter((s) => s.id).map((s) => s.id);
      expect(new Set(blockIds).size, `block ${block.type}`).toBe(blockIds.length);
    }
  });

  it('gives every input setting an id and a label', () => {
    const inputs = (schema.settings ?? []).filter(
      (s) => s.type !== 'header' && s.type !== 'paragraph'
    );
    for (const setting of inputs) {
      expect(setting.id, `setting without id: ${JSON.stringify(setting)}`).toBeTruthy();
      expect(setting.label, `setting ${setting.id} has no label`).toBeTruthy();
    }
  });

  it('keeps range settings within Shopify limits', () => {
    const ranges = [
      ...(schema.settings ?? []),
      ...(schema.blocks ?? []).flatMap((b) => b.settings ?? []),
    ].filter((s) => s.type === 'range');

    for (const range of ranges) {
      const steps = (range.max - range.min) / range.step;
      expect(steps, `${range.id} has ${steps} steps, Shopify allows 101`).toBeLessThanOrEqual(101);
      expect(range.default).toBeGreaterThanOrEqual(range.min);
      expect(range.default).toBeLessThanOrEqual(range.max);
    }
  });

  it('only references block types it declares, in presets', () => {
    const declared = new Set((schema.blocks ?? []).map((b) => b.type));
    for (const preset of schema.presets ?? []) {
      for (const block of preset.blocks ?? []) {
        expect(declared.has(block.type), `preset uses undeclared block "${block.type}"`).toBe(true);
      }
    }
  });

  it('does not exceed its own declared block limits in the preset', () => {
    const limits = Object.fromEntries(
      (schema.blocks ?? []).filter((b) => b.limit).map((b) => [b.type, b.limit])
    );
    for (const preset of schema.presets ?? []) {
      const counts = {};
      for (const block of preset.blocks ?? []) {
        counts[block.type] = (counts[block.type] ?? 0) + 1;
      }
      for (const [type, limit] of Object.entries(limits)) {
        expect(counts[type] ?? 0, `preset has too many "${type}" blocks`).toBeLessThanOrEqual(limit);
      }
    }
  });

  it('select defaults are one of the declared options', () => {
    const selects = [
      ...(schema.settings ?? []),
      ...(schema.blocks ?? []).flatMap((b) => b.settings ?? []),
    ].filter((s) => s.type === 'select' && s.default !== undefined);

    for (const select of selects) {
      const values = select.options.map((o) => o.value);
      expect(values, `${select.id} default not in options`).toContain(select.default);
    }
  });
});

describe('asset references', () => {
  const files = [
    ...SECTIONS.map((s) => path.join(THEME_ROOT, 'sections', `${s}.liquid`)),
    ...SNIPPETS.map((s) => path.join(THEME_ROOT, 'snippets', s)),
  ];

  it('every asset_url points at a file that exists', () => {
    const missing = [];
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/'([\w.-]+\.(?:css|js|svg|woff2|png|jpg))'\s*\|\s*asset_url/g)) {
        const asset = path.join(THEME_ROOT, 'assets', match[1]);
        if (!fs.existsSync(asset)) missing.push(`${path.basename(file)} -> ${match[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('every snippet rendered by name exists', () => {
    const missing = [];
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\{%-?\s*render\s+'([\w-]+)'/g)) {
        const snippet = path.join(THEME_ROOT, 'snippets', `${match[1]}.liquid`);
        if (!fs.existsSync(snippet)) missing.push(`${path.basename(file)} -> ${match[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('font files referenced by the stylesheet exist', () => {
    const css = fs.readFileSync(path.join(THEME_ROOT, 'assets/purelane-fonts.css'), 'utf8');
    const missing = [];
    for (const match of css.matchAll(/url\('([^']+)'\)/g)) {
      if (!fs.existsSync(path.join(THEME_ROOT, 'assets', match[1]))) missing.push(match[1]);
    }
    expect(missing).toEqual([]);
  });
});

describe('namespace isolation', () => {
  /**
   * Dawn's base.css defines .card, .price, .badge and .tag as live components.
   * Every Purelane class is pl- prefixed so the two cannot interact. This is
   * the guard that keeps it that way.
   */
  const DAWN_COLLISIONS = ['card', 'price', 'badge', 'tag', 'rating', 'grid', 'button'];

  it('purelane stylesheets only define pl- prefixed classes', () => {
    const sheets = fs
      .readdirSync(path.join(THEME_ROOT, 'assets'))
      .filter((f) => /^(purelane-|section-purelane-).*\.css$/.test(f));

    expect(sheets.length).toBeGreaterThan(0);

    const offenders = [];
    for (const sheet of sheets) {
      const css = fs.readFileSync(path.join(THEME_ROOT, 'assets', sheet), 'utf8');
      // Strip comments and url() values before looking for selectors: a font
      // filename like purelane-inter-latin.woff2 is not a class.
      const stripped = css
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/url\([^)]*\)/g, 'url()');
      for (const match of stripped.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
        const cls = match[1];
        if (!cls.startsWith('pl-') && cls !== 'visually-hidden') {
          offenders.push(`${sheet}: .${cls}`);
        }
      }
    }
    expect([...new Set(offenders)]).toEqual([]);
  });

  it('never emits a bare Dawn component class in markup', () => {
    const offenders = [];
    for (const file of files()) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/class="([^"]*)"/g)) {
        for (const cls of match[1].split(/\s+/)) {
          // Ignore Liquid interpolation and Shopify's own utility classes.
          if (!cls || cls.includes('{')) continue;
          if (DAWN_COLLISIONS.includes(cls)) {
            offenders.push(`${path.basename(file)}: .${cls}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  function files() {
    return [
      ...SECTIONS.map((s) => path.join(THEME_ROOT, 'sections', `${s}.liquid`)),
      ...SNIPPETS.map((s) => path.join(THEME_ROOT, 'snippets', s)),
    ];
  }

  it('every custom property in purelane CSS is pl- prefixed', () => {
    const sheets = fs
      .readdirSync(path.join(THEME_ROOT, 'assets'))
      .filter((f) => /^(purelane-|section-purelane-).*\.css$/.test(f));

    const offenders = [];
    for (const sheet of sheets) {
      const css = fs
        .readFileSync(path.join(THEME_ROOT, 'assets', sheet), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '');
      for (const match of css.matchAll(/--([a-zA-Z][\w-]*)\s*:/g)) {
        if (!match[1].startsWith('pl-')) offenders.push(`${sheet}: --${match[1]}`);
      }
    }
    expect([...new Set(offenders)]).toEqual([]);
  });
});

describe('theme editor safety', () => {
  it('no section reaches for a global element by id', () => {
    // getElementById in a section script is the prototype's bug: add the
    // section twice and the second copy is dead.
    const offenders = [];
    for (const file of fs
      .readdirSync(path.join(THEME_ROOT, 'assets'))
      .filter((f) => f.startsWith('purelane-') && f.endsWith('.js'))) {
      const js = fs.readFileSync(path.join(THEME_ROOT, 'assets', file), 'utf8');
      // The one legitimate use is the editor select bridge, which looks up
      // Shopify's own shopify-section-<id> wrapper.
      const calls = [...js.matchAll(/document\.getElementById\((.*?)\)/g)].map((m) => m[1]);
      for (const call of calls) {
        if (!call.includes('shopify-section-')) offenders.push(`${file}: ${call}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every section declares a backdrop depth setting so ordering is data, not position', () => {
    for (const name of SECTIONS.filter((s) => s !== 'purelane-backdrop')) {
      const schema = readSchema(name);
      const ids = (schema.settings ?? []).map((s) => s.id);
      expect(ids, `${name} has no scene setting`).toContain('scene');
      expect(readSection(name)).toContain('data-pl-scene=');
    }
  });

  it('every section root carries the editor hook attribute', () => {
    for (const name of SECTIONS) {
      expect(readSection(name), `${name}`).toContain('data-purelane-section');
      expect(readSection(name), `${name}`).toContain('section.shopify_attributes');
    }
  });

  it('every block loop emits block.shopify_attributes', () => {
    for (const name of SECTIONS) {
      const source = readSection(name);
      const schema = readSchema(name);
      if (!schema.blocks?.length) continue;
      expect(source, `${name} blocks are not selectable in the editor`).toContain(
        'block.shopify_attributes'
      );
    }
  });
});
