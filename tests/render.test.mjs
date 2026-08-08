/**
 * Render tests.
 *
 * Each section is rendered against controlled data and the output asserted.
 * The three seed edge cases from the brief - sold out, no image, very long
 * title - each get their own test, because each is a distinct branch.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  renderSection,
  renderSnippet,
  makeBlock,
  makeProduct,
  normalProduct,
  soldOutProduct,
  noImageProduct,
  longTitleProduct,
  unratedProduct,
  makeCombo,
  makeTier,
  makeReview,
} from './support/fixtures.mjs';
import { missingTranslations } from './support/shopify.mjs';

beforeEach(() => missingTranslations.clear());

const count = (html, needle) => html.split(needle).length - 1;

describe('product card', () => {
  it('renders a real add-to-cart form posting to /cart/add', async () => {
    const html = await renderSnippet('purelane-product-card', {
      product: normalProduct(),
      section_id: 's1',
    });
    expect(html).toContain('action="/cart/add"');
    expect(html).toContain('name="add"');
    expect(html).toContain('type="submit"');
  });

  it('gives every button an explicit type', async () => {
    const html = await renderSnippet('purelane-product-card', {
      product: normalProduct(),
      section_id: 's1',
    });
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button, `button without type: ${button}`).toMatch(/type="(submit|button)"/);
    }
  });

  it('renders a sold-out product without a cart form and with a disabled control', async () => {
    const html = await renderSnippet('purelane-product-card', {
      product: soldOutProduct(),
      section_id: 's1',
    });
    expect(html).not.toContain('action="/cart/add"');
    expect(html).toContain('disabled');
    expect(html).toMatch(/Sold out/i);
  });

  it('prefers the sold-out badge over the merchant badge', async () => {
    // The fixture carries badge "Top rated" AND is unavailable.
    const html = await renderSnippet('purelane-product-card', {
      product: soldOutProduct(),
      section_id: 's1',
    });
    expect(html).toMatch(/pl-pill[^>]*>\s*Sold out/i);
    expect(html).not.toContain('Top rated');
  });

  it('falls back to a placeholder for a product with no image', async () => {
    const html = await renderSnippet('purelane-product-card', {
      product: noImageProduct(),
      section_id: 's1',
    });
    expect(html).toContain('pl-media-placeholder');
    expect(html).toContain('data-placeholder');
    expect(html).not.toContain('<img');
    // Keeps the box so the grid does not reflow when an image is added later.
    expect(html).toMatch(/aspect-ratio:0\.64/);
  });

  it('renders a very long title in full without truncating', async () => {
    const product = longTitleProduct();
    const html = await renderSnippet('purelane-product-card', {
      product,
      section_id: 's1',
    });
    expect(html).toContain(product.title);
    expect(html).not.toContain('…');
  });

  it('omits the rating block entirely when a product has no rating', async () => {
    const html = await renderSnippet('purelane-product-card', {
      product: unratedProduct(),
      section_id: 's1',
    });
    expect(html).not.toContain('pl-rate');
    expect(html).not.toContain('0.0');
  });

  it('emits a responsive srcset and an alt attribute', async () => {
    const html = await renderSnippet('purelane-product-card', {
      product: normalProduct(),
      section_id: 's1',
    });
    expect(html).toContain('srcset=');
    expect(html).toContain('sizes=');
    expect(html).toMatch(/alt="[^"]+"/);
  });

  it('renders the thumb layout without a form or heading', async () => {
    const html = await renderSnippet('purelane-product-card', {
      product: makeProduct({ benefit: 'Cuts grease instantly' }),
      layout: 'thumb',
    });
    expect(html).toContain('pl-it');
    expect(html).toContain('Cuts grease instantly');
    expect(html).not.toContain('<form');
    expect(html).not.toContain('<h3');
  });

  it('honours the heading tag parameter', async () => {
    const h4 = await renderSnippet('purelane-product-card', {
      product: normalProduct(),
      heading_tag: 'h4',
      section_id: 's1',
    });
    expect(h4).toContain('<h4 class="pl-card__title">');
  });
});

describe('price', () => {
  it('formats money through the shop format rather than a hardcoded symbol', async () => {
    const html = await renderSnippet('purelane-price', {
      product: makeProduct({ price: 20000, compare_at_price: 29900 }),
    });
    expect(html).toContain('₹200');
    expect(html).toContain('₹299');
  });

  it('computes the discount instead of trusting typed copy', async () => {
    const html = await renderSnippet('purelane-price', {
      product: makeProduct({ price: 20000, compare_at_price: 29900 }),
    });
    // (29900-20000)/29900 = 33.1% -> 33
    expect(html).toContain('33% off');
  });

  it('renders no compare-at or saving when the product is not discounted', async () => {
    const html = await renderSnippet('purelane-price', {
      product: makeProduct({ price: 20000, compare_at_price: null }),
    });
    expect(html).not.toContain('<s>');
    expect(html).not.toContain('off');
  });

  it('can express the saving as an amount', async () => {
    const html = await renderSnippet('purelane-price', {
      product: makeProduct({ price: 49900, compare_at_price: 89700 }),
      style: 'amount',
    });
    expect(html).toContain('Save ₹398');
  });
});

describe('hero', () => {
  const heroBlocks = () => [
    makeBlock('promise', { icon: 'leaf', text: 'Plant powered' }),
    makeBlock('promise', { icon: 'shield', text: 'Safe for kids & pets' }),
    makeBlock('slide', {
      product: makeProduct({ mediaCount: 1, price: 20000, compare_at_price: 29900 }),
      label: 'Single bottle',
      saving_style: 'percent',
    }),
    makeBlock('slide', {
      product: makeProduct({ mediaCount: 3, price: 49900, compare_at_price: 89700 }),
      label: 'Any 3 products',
      saving_style: 'amount',
    }),
  ];

  it('marks only the first slide active and the rest inert', async () => {
    const html = await renderSection('purelane-hero', { blocks: heroBlocks() });
    expect(count(html, 'data-pl-slide')).toBe(2);
    expect(count(html, 'pl-hslide pl-hs1 pl-on')).toBe(1);
    // The inactive slide must be out of the tab order.
    expect(html).toContain('inert');
  });

  it('derives the slide layout class from the image count', async () => {
    const html = await renderSection('purelane-hero', { blocks: heroBlocks() });
    expect(html).toContain('pl-hs1'); // one-bottle slide
    expect(html).toContain('pl-hs3'); // three-bottle slide
  });

  it('preloads the LCP image and loads it eagerly, lazily for the rest', async () => {
    const html = await renderSection('purelane-hero', { blocks: heroBlocks() });
    expect(html).toContain('rel="preload"');
    expect(html).toContain('fetchpriority="high"');
    expect(count(html, 'loading="eager"')).toBe(1);
    expect(count(html, 'loading="lazy"')).toBeGreaterThan(0);
  });

  it('renders dots as a tablist with roving tabindex', async () => {
    const html = await renderSection('purelane-hero', { blocks: heroBlocks() });
    expect(html).toContain('role="tablist"');
    expect(count(html, 'role="tab"')).toBe(2);
    expect(count(html, 'aria-selected="true"')).toBe(1);
    expect(count(html, 'tabindex="-1"')).toBe(1);
  });

  it('splits the heading across lines and highlights the last one', async () => {
    const html = await renderSection('purelane-hero', {
      settings: { heading: 'Clean\nThat', heading_highlight: 'Lasts' },
      blocks: heroBlocks(),
    });
    expect(html).toContain('Clean<br />\nThat');
    expect(html).toContain('<span class="pl-lime">Lasts</span>');
  });

  it('renders no dots for a single slide', async () => {
    const html = await renderSection('purelane-hero', {
      blocks: [makeBlock('slide', { product: normalProduct(), label: 'One' })],
    });
    expect(html).not.toContain('role="tablist"');
  });
});

describe('product grid', () => {
  it('renders a card per product from the collection', async () => {
    const collection = { products: [normalProduct(), soldOutProduct(), noImageProduct()] };
    const html = await renderSection('purelane-product-grid', {
      settings: { collection, products_to_show: 8 },
    });
    expect(count(html, 'pl-card ')).toBe(3);
  });

  it('respects the products_to_show limit', async () => {
    const collection = { products: Array.from({ length: 12 }, () => normalProduct()) };
    const html = await renderSection('purelane-product-grid', {
      settings: { collection, products_to_show: 4 },
    });
    expect(count(html, 'pl-card ')).toBe(4);
  });

  it('shows a helpful empty state when no collection is chosen', async () => {
    const html = await renderSection('purelane-product-grid', { settings: { collection: null } });
    expect(html).toContain('Choose a collection');
    expect(html).toContain('pl-media-placeholder');
  });

  it('lazy-loads every card by default', async () => {
    const collection = { products: Array.from({ length: 8 }, () => normalProduct()) };
    const html = await renderSection('purelane-product-grid', {
      settings: { collection, eager_first_row: false },
    });
    expect(count(html, 'loading="eager"')).toBe(0);
  });

  it('eager-loads the first row only when explicitly opted in', async () => {
    const collection = { products: Array.from({ length: 8 }, () => normalProduct()) };
    const html = await renderSection('purelane-product-grid', {
      settings: { collection, eager_first_row: true },
    });
    expect(count(html, 'loading="eager"')).toBe(4);
  });

  it('staggers the reveal across the first row only', async () => {
    const collection = { products: Array.from({ length: 8 }, () => normalProduct()) };
    const html = await renderSection('purelane-product-grid', { settings: { collection } });
    expect(count(html, 'pl-rv-d3')).toBe(2);
    expect(html).not.toContain('pl-rv-d5');
  });
});

describe('combos', () => {
  it('computes the saving from compare-at rather than copy', async () => {
    const html = await renderSection('purelane-combos', {
      blocks: [makeBlock('combo', { combo: makeCombo() })],
    });
    expect(html).toContain('You save ₹398');
    expect(html).toContain('₹499');
    expect(html).toContain('₹897');
  });

  it('derives the product count from the referenced products', async () => {
    const html = await renderSection('purelane-combos', {
      blocks: [makeBlock('combo', { combo: makeCombo() })],
    });
    expect(html).toContain('3 products');
  });

  it('applies the promoted treatment only to featured combos', async () => {
    const html = await renderSection('purelane-combos', {
      blocks: [
        makeBlock('combo', { combo: makeCombo({ featured: false }) }),
        makeBlock('combo', { combo: makeCombo({ featured: true }) }),
      ],
    });
    expect(count(html, 'pl-hero-combo')).toBe(1);
  });

  it('makes the rail keyboard reachable', async () => {
    const html = await renderSection('purelane-combos', {
      blocks: [makeBlock('combo', { combo: makeCombo() })],
    });
    expect(html).toMatch(/class="pl-comborail[^"]*"\s+tabindex="0"/);
    expect(html).toContain('role="group"');
  });

  it('shows an empty state when no metaobject is picked', async () => {
    const html = await renderSection('purelane-combos', {
      blocks: [makeBlock('combo', { combo: null })],
    });
    expect(html).toContain('Add a combo block');
  });
});

describe('bundles', () => {
  it('computes the per-product price from the real bundle price', async () => {
    const html = await renderSection('purelane-bundles', {
      blocks: [makeBlock('tier', { tier: makeTier({ quantity: 3 }) })],
    });
    // 49900 / 3 = 16633 -> ₹166
    expect(html).toContain('Flat ₹166 per product');
  });

  it('tightens the thumbnail cluster past three products', async () => {
    const five = Array.from({ length: 5 }, () => normalProduct());
    const html = await renderSection('purelane-bundles', {
      blocks: [
        makeBlock('tier', { tier: makeTier({ quantity: 2, products: [normalProduct(), normalProduct()] }) }),
        makeBlock('tier', { tier: makeTier({ quantity: 5, products: five }) }),
      ],
    });
    expect(count(html, 'pl-tierpix pl-five')).toBe(1);
  });

  it('renders each benefit as a list item', async () => {
    const html = await renderSection('purelane-bundles', {
      blocks: [makeBlock('tier', { tier: makeTier() })],
    });
    expect(count(html, '<li>')).toBe(3);
  });
});

describe('reviews rail', () => {
  const reviewBlocks = () => [
    makeBlock('review', { review: makeReview({ title: 'Works like a charm', rating: 5 }) }),
    makeBlock('review', { review: makeReview({ title: 'Best dishwash ever', rating: 4 }) }),
  ];

  it('duplicates the track for the seamless loop', async () => {
    const html = await renderSection('purelane-reviews', { blocks: reviewBlocks() });
    expect(count(html, 'class="pl-glass-2 pl-rcard"')).toBe(4); // 2 reviews x 2 passes
  });

  it('hides the duplicated half from assistive tech', async () => {
    const html = await renderSection('purelane-reviews', { blocks: reviewBlocks() });
    // Exactly half the cards are decorative.
    expect(count(html, 'aria-hidden="true" inert')).toBe(2);
  });

  it('gives stars a readable accessible name once, not per star', async () => {
    const html = await renderSection('purelane-reviews', { blocks: reviewBlocks() });
    expect(html).toContain('Rated 5 out of 5');
    expect(count(html, 'Rated 5 out of 5')).toBe(1);
  });

  it('calculates the aggregate from the reviews', async () => {
    const html = await renderSection('purelane-reviews', {
      settings: { aggregate_source: 'calculated' },
      blocks: reviewBlocks(),
    });
    // (5 + 4) / 2 = 4.5
    expect(html).toContain('4.5 from 2 reviews');
  });

  it('uses the typed aggregate when told to', async () => {
    const html = await renderSection('purelane-reviews', {
      settings: { aggregate_source: 'manual', aggregate_text: '4.8 from 8,000+ reviews' },
      blocks: reviewBlocks(),
    });
    expect(html).toContain('4.8 from 8,000+ reviews');
  });
});

describe('backdrop', () => {
  it('references the water layers as cached assets, not inline SVG', async () => {
    const html = await renderSection('purelane-backdrop');
    expect(html).toContain('purelane-water-a.svg');
    expect(html).toContain('purelane-water-s.svg');
    expect(html).not.toContain('<svg');
  });

  it('renders the configured number of bubbles', async () => {
    const html = await renderSection('purelane-backdrop', { settings: { bubble_count: 4 } });
    expect(count(html, '--pl-x:')).toBe(4);
  });

  it('can drop the water layers entirely', async () => {
    const html = await renderSection('purelane-backdrop', { settings: { show_water: false } });
    expect(html).not.toContain('purelane-water-a.svg');
  });

  it('is hidden from assistive technology', async () => {
    const html = await renderSection('purelane-backdrop');
    expect(html).toContain('aria-hidden="true"');
  });
});

describe('translations', () => {
  it('resolves every key the sections ask for', async () => {
    missingTranslations.clear();
    await renderSection('purelane-hero', {
      blocks: [makeBlock('slide', { product: normalProduct(), label: 'One' })],
    });
    await renderSection('purelane-product-grid', {
      settings: { collection: { products: [normalProduct()] } },
    });
    await renderSection('purelane-combos', {
      blocks: [makeBlock('combo', { combo: makeCombo() })],
    });
    await renderSection('purelane-bundles', {
      blocks: [makeBlock('tier', { tier: makeTier() })],
    });
    await renderSection('purelane-reviews', {
      blocks: [makeBlock('review', { review: makeReview() })],
    });
    expect([...missingTranslations]).toEqual([]);
  });
});
