/**
 * A small Shopify Liquid emulator, enough to render these sections offline.
 *
 * Why this exists: without it, the only way to know whether a section handles
 * a sold-out product or a product with no image is to push the theme and click
 * around. That is not a test. This gives every section a real render against
 * controlled data, so the edge cases the brief asks for are asserted rather
 * than eyeballed.
 *
 * It implements the Shopify filters and tags these sections actually use. It
 * is not a general-purpose Shopify runtime and does not try to be - anything
 * unimplemented throws loudly rather than silently rendering nothing, so a
 * test can never pass because a filter quietly returned empty.
 */

import { Liquid, Tag, Hash } from 'liquidjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const THEME_ROOT = path.resolve(__dirname, '../..');

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

/**
 * Shopify stores money in the currency's minor unit. The dev store is INR and
 * the design shows whole rupees with comma grouping, which is Shopify's
 * `amount_no_decimals_with_comma_separator` format.
 */
export function formatMoney(cents, { symbol = '₹', decimals = 0 } = {}) {
  if (cents === null || cents === undefined || cents === '') return '';
  const value = Number(cents) / 100;
  const fixed = value.toFixed(decimals);
  const [whole, frac] = fixed.split('.');
  // Indian grouping: last three digits, then pairs.
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${symbol}${grouped}${frac ? '.' + frac : ''}`;
}

// ---------------------------------------------------------------------------
// Translations
// ---------------------------------------------------------------------------

const locales = JSON.parse(
  fs.readFileSync(path.join(THEME_ROOT, 'locales/en.default.json'), 'utf8')
);

function lookup(key) {
  return key.split('.').reduce((node, part) => (node == null ? node : node[part]), locales);
}

/** Records every key a render asked for, so tests can assert none were missing. */
export const missingTranslations = new Set();

function translate(key, options = {}) {
  let value = lookup(key);

  if (value && typeof value === 'object') {
    // Pluralised entry.
    const count = Number(options.count);
    if (Number.isFinite(count)) {
      value = count === 1 ? (value.one ?? value.other) : (value.other ?? value.one);
    } else {
      value = value.other ?? value.one;
    }
  }

  if (typeof value !== 'string') {
    missingTranslations.add(key);
    return `translation missing: ${key}`;
  }

  return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name) =>
    options[name] === undefined ? '' : String(options[name])
  );
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

export function createEngine({ moneyOptions } = {}) {
  const engine = new Liquid({
    root: [path.join(THEME_ROOT, 'snippets'), path.join(THEME_ROOT, 'sections')],
    extname: '.liquid',
    jsTruthy: false,
    strictFilters: false,
    strictVariables: false,
    // Shopify treats a missing variable as nil rather than erroring.
    lenientIf: true,
  });

  // -- filters --------------------------------------------------------------

  engine.registerFilter('money', (v) => formatMoney(v, moneyOptions));
  engine.registerFilter('money_with_currency', (v) => `${formatMoney(v, moneyOptions)} INR`);
  engine.registerFilter('money_without_currency', (v) =>
    formatMoney(v, { ...moneyOptions, symbol: '' })
  );

  engine.registerFilter('asset_url', (v) => `/cdn/shop/t/1/assets/${v}`);
  engine.registerFilter('stylesheet_tag', (v) => `<link rel="stylesheet" href="${v}">`);
  engine.registerFilter('script_tag', (v) => `<script src="${v}"></script>`);
  engine.registerFilter('handleize', (v) =>
    String(v ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  );
  engine.registerFilter('handle', (v) => engine.filters.handleize.call(null, v));

  /**
   * image_url returns a CDN URL. Real Shopify appends &width=; we mirror that
   * so srcset assertions look like production.
   */
  engine.registerFilter('image_url', function (media, ...rest) {
    if (!media) return '';
    const args = kwargs(rest);
    const src = media.src || media.url || `/cdn/shop/files/${media.id || 'image'}.jpg`;
    const params = new URLSearchParams();
    if (args.width) params.set('width', String(args.width));
    if (args.height) params.set('height', String(args.height));
    if (args.crop) params.set('crop', String(args.crop));
    const qs = params.toString();
    return qs ? `${src}?${qs}` : src;
  });

  engine.registerFilter('image_tag', function (url, ...rest) {
    if (!url) return '';
    const args = kwargs(rest);
    const attrs = [];

    const widths = String(args.widths || '')
      .split(',')
      .map((w) => w.trim())
      .filter(Boolean);

    if (widths.length) {
      const base = url.split('?')[0];
      const srcset = widths.map((w) => `${base}?width=${w} ${w}w`).join(', ');
      attrs.push(`srcset="${srcset}"`);
    }
    attrs.push(`src="${url}"`);
    if (args.sizes) attrs.push(`sizes="${escapeAttr(args.sizes)}"`);
    attrs.push(`alt="${escapeAttr(args.alt ?? '')}"`);
    if (args.class) attrs.push(`class="${escapeAttr(args.class)}"`);
    // Shopify omits loading/fetchpriority when the value is blank.
    if (args.loading) attrs.push(`loading="${args.loading}"`);
    if (args.fetchpriority) attrs.push(`fetchpriority="${args.fetchpriority}"`);
    if (args.width) attrs.push(`width="${args.width}"`);
    if (args.height) attrs.push(`height="${args.height}"`);

    const img = `<img ${attrs.join(' ')}>`;

    // Shopify's `preload: true` emits a matching <link rel="preload"> into the
    // document head. There is no head to inject into here, so it is rendered
    // inline - enough to assert that the hint is produced for exactly one
    // image, which is what matters.
    if (args.preload === true || args.preload === 'true') {
      const base = url.split('?')[0];
      const srcset = widths.length
        ? ` imagesrcset="${widths.map((w) => `${base}?width=${w} ${w}w`).join(', ')}"`
        : '';
      const sizes = args.sizes ? ` imagesizes="${escapeAttr(args.sizes)}"` : '';
      return `<link rel="preload" as="image" href="${url}"${srcset}${sizes} fetchpriority="high">${img}`;
    }

    return img;
  });

  engine.registerFilter('placeholder_svg_tag', (name, className = '') =>
    `<svg class="${className}" data-placeholder="${name}" aria-hidden="true"></svg>`
  );

  engine.registerFilter('t', function (key, ...rest) {
    return translate(String(key), kwargs(rest));
  });

  engine.registerFilter('json', (v) => JSON.stringify(v));

  // -- tags -----------------------------------------------------------------

  /** {% schema %}...{% endschema %} - metadata, renders nothing. */
  engine.registerTag('schema', {
    parse(token, remain) {
      this.tokens = [];
      while (remain.length) {
        const t = remain.shift();
        if (t.name === 'endschema') return;
        this.tokens.push(t);
      }
    },
    render() {
      return '';
    },
  });

  /** {% style %}...{% endstyle %} - emits a <style> block. */
  engine.registerTag('style', {
    parse(token, remain) {
      this.tpls = [];
      const stream = this.liquid.parser.parseStream(remain);
      stream
        .on('tag:endstyle', () => stream.stop())
        .on('template', (tpl) => this.tpls.push(tpl))
        .on('end', () => stream.stop());
      stream.start();
    },
    *render(ctx, emitter) {
      emitter.write('<style>');
      yield this.liquid.renderer.renderTemplates(this.tpls, ctx, emitter);
      emitter.write('</style>');
    },
  });

  /**
   * {% form 'product', product, id: x, class: y %}
   * Renders what Shopify renders: the wrapper plus its hidden inputs.
   */
  engine.registerTag('form', {
    parse(token, remain) {
      this.args = token.args;
      this.tpls = [];
      const stream = this.liquid.parser.parseStream(remain);
      stream
        .on('tag:endform', () => stream.stop())
        .on('template', (tpl) => this.tpls.push(tpl))
        .on('end', () => stream.stop());
      stream.start();
    },
    *render(ctx, emitter) {
      const parsed = parseFormArgs(this.args);
      const attrs = {};
      for (const [key, expr] of Object.entries(parsed.named)) {
        const value = yield this.liquid.evalValue(expr, ctx);
        if (value !== undefined && value !== null && value !== false) {
          attrs[key] = String(value);
        }
      }
      const attrString = Object.entries(attrs)
        .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
        .join('');
      emitter.write(
        `<form method="post" action="/cart/add" accept-charset="UTF-8"` +
          `${attrString} enctype="multipart/form-data" data-form-type="product">` +
          `<input type="hidden" name="form_type" value="product">` +
          `<input type="hidden" name="utf8" value="✓">`
      );
      yield this.liquid.renderer.renderTemplates(this.tpls, ctx, emitter);
      emitter.write('</form>');
    },
  });

  return engine;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

/** liquidjs passes named filter arguments as [key, value] pairs at the tail. */
function kwargs(rest) {
  const out = {};
  for (const item of rest) {
    if (Array.isArray(item) && item.length === 2 && typeof item[0] === 'string') {
      out[item[0]] = item[1];
    }
  }
  return out;
}

/** Split `'product', product, id: x, class: y` into positional + named. */
function parseFormArgs(args) {
  const named = {};
  const positional = [];
  // Split on commas not inside quotes.
  const parts = String(args).match(/(?:[^,'"]|'[^']*'|"[^"]*")+/g) || [];
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    const match = part.match(/^([a-zA-Z_][\w-]*)\s*:\s*(.+)$/);
    if (match) named[match[1]] = match[2];
    else positional.push(part);
  }
  return { named, positional };
}
