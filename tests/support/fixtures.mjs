/**
 * Test fixtures: products, metaobjects and section context.
 *
 * The three products the brief asks for in the seed data each have a fixture
 * here, because each one is a branch in the card:
 *   - soldOutProduct   unavailable, no add-to-cart form
 *   - noImageProduct   featured_media null, placeholder path
 *   - longTitleProduct a title long enough to test wrapping
 */

import { createEngine, THEME_ROOT } from './shopify.mjs';
import fs from 'node:fs';
import path from 'node:path';

let idCounter = 1000;
const nextId = () => ++idCounter;

export function makeImage(overrides = {}) {
  const id = nextId();
  return {
    id,
    media_type: 'image',
    src: `/cdn/shop/files/product-${id}.png`,
    url: `/cdn/shop/files/product-${id}.png`,
    width: 1100,
    height: 1720,
    alt: overrides.alt ?? '',
    ...overrides,
  };
}

export function makeProduct(overrides = {}) {
  const id = overrides.id ?? nextId();
  const price = overrides.price ?? 20000;
  const compare = overrides.compare_at_price === undefined ? 29900 : overrides.compare_at_price;
  const available = overrides.available !== false;
  const mediaCount = overrides.mediaCount ?? 1;

  const media =
    overrides.media ??
    Array.from({ length: mediaCount }, () => makeImage({ alt: overrides.title || 'Product' }));

  const variant = {
    id: nextId(),
    price,
    compare_at_price: compare,
    available,
    title: 'Default',
  };

  const title = overrides.title ?? 'Tap cleaner & limescale remover';

  return {
    id,
    title,
    handle: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    url: `/products/${id}`,
    available,
    price,
    compare_at_price: compare,
    created_at: overrides.created_at ?? '2020-01-01T00:00:00Z',
    media,
    featured_media: overrides.featured_media === null ? null : (media[0] ?? null),
    selected_or_first_available_variant: variant,
    variants: [variant],
    metafields: {
      reviews: {
        rating:
          overrides.rating === null
            ? {}
            : { value: { rating: overrides.rating ?? 4.8, scale_min: 1, scale_max: 5 } },
        rating_count: { value: overrides.ratingCount ?? 237 },
      },
      purelane: {
        badge: { value: overrides.badge ?? null },
        benefit: { value: overrides.benefit ?? null },
      },
    },
    ...(overrides.extra ?? {}),
  };
}

export const normalProduct = () =>
  makeProduct({ title: 'Tap cleaner & limescale remover', badge: 'Best seller' });

export const soldOutProduct = () =>
  makeProduct({
    title: 'Copper, bronze & brass cleaner',
    available: false,
    badge: 'Top rated',
  });

export const noImageProduct = () =>
  makeProduct({
    title: 'Washing machine cleaner & descaler',
    media: [],
    featured_media: null,
  });

export const longTitleProduct = () =>
  makeProduct({
    title:
      'Purelane Concentrated Plant-Based Multi-Surface Kitchen Degreaser and Limescale Remover Refill Pouch, Lemongrass and Vetiver, 5 Litre Family Pack',
  });

export const unratedProduct = () =>
  makeProduct({ title: 'Brand new floor cleaner', rating: null, ratingCount: 0 });

// ---------------------------------------------------------------------------
// Metaobjects
// ---------------------------------------------------------------------------

/** Metaobject fields are accessed as `obj.field.value` in Liquid. */
const field = (value) => ({ value });

export function makeCombo(overrides = {}) {
  const products = overrides.products ?? [normalProduct(), normalProduct(), normalProduct()];
  const bundle =
    overrides.bundle ??
    makeProduct({ title: 'Kitchen essentials', price: 49900, compare_at_price: 89700 });
  return {
    system: { id: `gid://combo/${nextId()}`, handle: 'kitchen-essentials' },
    title: field(overrides.title ?? 'Kitchen essentials'),
    flag: field(overrides.flag ?? 'Most popular'),
    bundle_product: field(bundle),
    products: field(products),
    includes: field(
      overrides.includes ??
        'Includes: Foaming Kitchen Cleaner, Dishwash Gel & Tap Cleaner. Everything for a sparkling kitchen.'
    ),
    featured: field(overrides.featured ?? false),
    cta_label: field(overrides.cta_label ?? 'Shop bundle'),
    cta_url: field(overrides.cta_url ?? null),
  };
}

export function makeTier(overrides = {}) {
  const bundle =
    overrides.bundle ??
    makeProduct({ title: 'Any 3 products', price: 49900, compare_at_price: 89700 });
  return {
    system: { id: `gid://tier/${nextId()}`, handle: 'most-popular' },
    tag: field(overrides.tag ?? 'Most popular'),
    quantity: field(overrides.quantity ?? 3),
    bundle_product: field(bundle),
    products: field(overrides.products ?? [normalProduct(), normalProduct(), normalProduct()]),
    benefits: field(
      overrides.benefits ?? ['Pick any three products', 'Covers kitchen and laundry', 'Free shipping across India']
    ),
    featured: field(overrides.featured ?? false),
    cta_label: field(overrides.cta_label ?? 'Build this box'),
    cta_url: field(overrides.cta_url ?? null),
  };
}

export function makeReview(overrides = {}) {
  return {
    system: { id: `gid://review/${nextId()}`, handle: 'works-like-a-charm' },
    title: field(overrides.title ?? 'Works like a charm'),
    body: field(
      overrides.body ??
        'Finally an eco option that cleans as well as the chemical detergent I used for years.'
    ),
    rating: field(overrides.rating ?? 5),
    author: field(overrides.author ?? 'Anita'),
    product: field(overrides.product ?? null),
  };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/** Read a section's {% schema %} without rendering it. */
export function readSchema(sectionName) {
  const source = fs.readFileSync(
    path.join(THEME_ROOT, 'sections', `${sectionName}.liquid`),
    'utf8'
  );
  const match = source.match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/);
  if (!match) throw new Error(`no {% schema %} in ${sectionName}`);
  return JSON.parse(match[1]);
}

/** Default settings for a section, taken from its own schema. */
export function defaultSettings(sectionName) {
  const schema = readSchema(sectionName);
  const out = {};
  const walk = (settings) => {
    for (const setting of settings ?? []) {
      if (setting.id !== undefined && setting.default !== undefined) {
        out[setting.id] = setting.default;
      }
    }
  };
  walk(schema.settings);
  return out;
}

let blockCounter = 0;

export function makeBlock(type, settings = {}) {
  blockCounter += 1;
  return {
    id: `block-${blockCounter}`,
    type,
    settings,
    shopify_attributes: `data-shopify-editor-block="{&quot;id&quot;:&quot;block-${blockCounter}&quot;}"`,
  };
}

/**
 * Render a section with a controlled context.
 * Returns the HTML string.
 */
export async function renderSection(sectionName, { settings = {}, blocks = [], id = 'test-section' } = {}) {
  const engine = createEngine();
  const source = fs.readFileSync(
    path.join(THEME_ROOT, 'sections', `${sectionName}.liquid`),
    'utf8'
  );

  const section = {
    id,
    settings: { ...defaultSettings(sectionName), ...settings },
    blocks,
    shopify_attributes: `data-shopify-editor-section="{&quot;id&quot;:&quot;${id}&quot;}"`,
  };

  return engine.parseAndRender(source, {
    section,
    settings: { page_width: 1200 },
    shop: { money_format: '₹{{amount_no_decimals_with_comma_separator}}' },
  });
}

/** Render an arbitrary snippet directly. */
export async function renderSnippet(name, scope = {}) {
  const engine = createEngine();
  return engine.renderFile(name, scope);
}
