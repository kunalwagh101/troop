/**
 * Builds a standalone HTML page from the rendered sections, using the real
 * stylesheets, so a browser can be pointed at the built theme without a
 * Shopify store.
 *
 * Used by the accessibility tests and by the computed-style comparison against
 * the prototype.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  readSchema,
  renderSection,
  makeBlock,
  makeProduct,
  normalProduct,
  soldOutProduct,
  noImageProduct,
  longTitleProduct,
  makeCombo,
  makeTier,
  makeReview,
} from '../support/fixtures.mjs';
import { THEME_ROOT } from '../support/shopify.mjs';

export const OUTPUT_DIR = path.join(THEME_ROOT, 'tests/visual/output');

/**
 * Product art extracted from the prototype, reused as local product images so
 * the harness renders something representative rather than broken images.
 */
const ART = ['purelane-water-c.svg']; // any local svg; shape is what matters

/** Inline every referenced theme stylesheet so the page needs no server. */
function inlineStyles(html) {
  const seen = new Set();
  let css = '';
  for (const match of html.matchAll(/<link rel="stylesheet" href="[^"]*\/assets\/([^"?]+)"[^>]*>/g)) {
    const file = match[1];
    if (seen.has(file)) continue;
    seen.add(file);
    const full = path.join(THEME_ROOT, 'assets', file);
    if (fs.existsSync(full)) css += `\n/* ${file} */\n${fs.readFileSync(full, 'utf8')}`;
  }
  const stripped = html.replace(/<link rel="stylesheet"[^>]*>/g, '');
  return { html: stripped, css };
}

/** Point font and image URLs at the local filesystem. */
function localiseUrls(text) {
  return text
    .replace(/\/cdn\/shop\/t\/1\/assets\//g, `${THEME_ROOT}/assets/`)
    .replace(/url\('purelane-/g, `url('${THEME_ROOT}/assets/purelane-`);
}

function heroBlocks() {
  return [
    makeBlock('promise', { icon: 'leaf', text: 'Plant powered' }),
    makeBlock('promise', { icon: 'shield', text: 'Safe for kids & pets' }),
    makeBlock('promise', { icon: 'droplet', text: 'Zero harsh chemicals' }),
    makeBlock('slide', {
      product: makeProduct({ mediaCount: 1, price: 20000, compare_at_price: 29900 }),
      label: 'Single bottle',
      saving_style: 'percent',
    }),
    makeBlock('slide', {
      product: makeProduct({ mediaCount: 2, price: 34900, compare_at_price: 59800 }),
      label: 'Any 2 products',
      saving_style: 'amount',
    }),
    makeBlock('slide', {
      product: makeProduct({ mediaCount: 3, price: 49900, compare_at_price: 89700 }),
      label: 'Any 3 products',
      saving_style: 'amount',
    }),
  ];
}

/**
 * The grid deliberately includes all three seed edge cases, so the harness
 * exercises them under a real browser and under axe.
 */
function gridCollection() {
  return {
    products: [
      normalProduct(),
      makeProduct({ title: 'Kitchen cleaner, foaming', badge: 'Best seller' }),
      soldOutProduct(),
      noImageProduct(),
      longTitleProduct(),
      makeProduct({ title: 'Natural herbal floor cleaner' }),
      makeProduct({ title: 'Gentle hydrating liquid handwash' }),
      makeProduct({ title: 'Non-toxic toilet cleaner' }),
    ],
  };
}

/**
 * Shopify wraps every rendered section in
 *   <div id="shopify-section-{id}" class="{schema.class}">
 * The schema `class` therefore lands on the wrapper, not on anything the
 * section template itself emits. The harness has to do the same or selectors
 * scoped to that class will not resolve.
 */
async function section(name, options = {}) {
  const schema = readSchema(name);
  const id = options.id ?? name;
  const html = await renderSection(name, options);
  const tag = schema.tag ?? 'div';
  return `<${tag} id="shopify-section-${id}" class="shopify-section ${schema.class ?? ''}">${html}</${tag}>`;
}

export async function buildHarness() {
  const parts = await Promise.all([
    section('purelane-backdrop', { id: 'backdrop' }),
    section('purelane-hero', { id: 'hero', blocks: heroBlocks() }),
    section('purelane-reviews', {
      id: 'reviews',
      blocks: [
        makeBlock('review', { review: makeReview({ title: 'Works like a charm', rating: 5 }) }),
        makeBlock('review', { review: makeReview({ title: 'Best dishwash ever', rating: 5 }) }),
        makeBlock('review', { review: makeReview({ title: 'Dog friendly', rating: 4 }) }),
      ],
    }),
    section('purelane-combos', {
      id: 'combos',
      blocks: [
        makeBlock('combo', { combo: makeCombo({ title: 'Kitchen essentials' }) }),
        makeBlock('combo', { combo: makeCombo({ title: 'Laundry care bundle', flag: null }) }),
        makeBlock('combo', {
          combo: makeCombo({ title: 'Complete home bundle', featured: true, flag: 'Best value' }),
        }),
      ],
    }),
    section('purelane-bundles', {
      id: 'bundles',
      blocks: [
        makeBlock('tier', {
          tier: makeTier({
            tag: 'Starter',
            quantity: 2,
            products: [normalProduct(), normalProduct()],
          }),
        }),
        makeBlock('tier', { tier: makeTier({ tag: 'Most popular', quantity: 3, featured: true }) }),
        makeBlock('tier', {
          tier: makeTier({
            tag: 'Whole home',
            quantity: 5,
            products: Array.from({ length: 5 }, () => normalProduct()),
          }),
        }),
      ],
    }),
    section('purelane-product-grid', {
      id: 'grid',
      settings: { collection: gridCollection() },
    }),
  ]);

  const body = parts.join('\n');
  const { html, css } = inlineStyles(body);

  // Dawn provides .visually-hidden globally; the harness needs it too.
  const support = `
    .visually-hidden{position:absolute!important;overflow:hidden;width:1px;height:1px;
      margin:-1px;padding:0;border:0;clip:rect(0 0 0 0);word-wrap:normal!important}
    html,body{margin:0;padding:0}
  `;

  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Purelane sections harness</title>
<style>${support}${localiseUrls(css)}</style>
</head>
<body>
${localiseUrls(html)}
</body>
</html>`;

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const file = path.join(OUTPUT_DIR, 'harness.html');
  fs.writeFileSync(file, page);
  return file;
}

export const PROTOTYPE = path.join(THEME_ROOT, 'reference/purelane-homepage.html');
