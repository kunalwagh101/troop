# Build notes

What I changed and why, what's done, and what I'd do next.

`docs/PROTOTYPE-AUDIT.md` covers what I'd flag about the original file — this
covers the decisions I made building on top of it.

---

## Where this got to

**Built, tested, and ready to run against a store:**

| | |
|---|---|
| 01 Hero | `sections/purelane-hero.liquid` |
| 02 Shop / product grid | `sections/purelane-product-grid.liquid` |
| 03 Best-selling combos | `sections/purelane-combos.liquid` |
| 04 Bundles | `sections/purelane-bundles.liquid` |
| 05 Reviews rail | `sections/purelane-reviews.liquid` |
| Scene backdrop | `sections/purelane-backdrop.liquid` |

All five, plus the backdrop extracted out of the page chrome so the other five
don't depend on document order.

**Not done, and I'd rather say so plainly than let you find it:**

- **There is no dev store URL in this submission.** Everything here is verified
  against the test suite, which renders the real Liquid and drives the real
  components in a real browser — but nobody has pushed it to a Shopify store,
  seeded eight products, or clicked through the theme editor. That's the gap.
  `docs/SETUP.md` is the exact sequence to close it and should take about
  twenty minutes.
- **Bonus sections** (ingredients, pillars, proof, full range, why-bundles,
  categories, trust bar, signup, footer, nav, ticker, sticky CTA) are not
  built. The brief said get the five right first.
- **Cart behaviour after add** is a plain form POST, so it does a full page
  reload. Dawn's `cart-notification` drawer would be a small enhancement; I
  left the no-JavaScript path as the baseline rather than making the drawer the
  only path.

---

## The decisions worth explaining

### One card, four users

The brief says "several sections render similar cards, build accordingly", so
`snippets/purelane-product-card.liquid` has two layouts and serves the shop
grid, the combo trays and the bundle tier clusters. Price, badge, rating,
media, icons and the section head are each their own snippet underneath.

The thing that made this work rather than become a parameter swamp was
splitting on *shape*, not on *section*. A card is either a full card or a
thumbnail; which section it's in doesn't change its markup, only its data.

### Metaobjects for combos, tiers and reviews

Section blocks would have been quicker. I used metaobjects because a combo is
content in its own right: "Kitchen essentials" wants to appear in this rail,
on a bundles landing page, and in a cart upsell. Section blocks can't be shared
between sections, so that copy would be retyped in each place and drift.

Definitions are in `shopify/definitions.json` with `tools/create-definitions.mjs`
to create them, so the data model is diffable and setting up a second store is
one command.

### Ratings use the standard `reviews.*` metafields

Not a `purelane.*` namespace. Judge.me, Loox, Okendo, Yotpo and Shopify's own
review app all write to `reviews.rating` and `reviews.rating_count`, and Dawn's
`card-product.liquid` reads them. Installing a review app later populates these
cards with no theme change.

### Bundle pricing: what I did and what I'd want

A tier claims "any three products, ₹499". That's a statement about a cart, and
Liquid can't enforce it. Three options:

1. A real bundle product per tier — price and saving come from Shopify, the
   tier is purchasable. **This is what's built.**
2. Shopify Bundles (first-party app) or a Cart Transform Function, for genuine
   mix-and-match where the customer picks.
3. A text field where the merchant types ₹499.

(3) is what the prototype implies and it's the one I refused to build: a typed
price sitting next to a cart that charges something else is a support ticket
waiting to happen. (1) ships today; each tier has a `cta_url` to hand off to (2)
when the merchant is ready.

### Namespacing everything `pl-`

The prototype uses `.card`, `.price`, `.badge` and `.tag`. All four are live
component classes in Dawn's `base.css`. Rather than hope they never interact,
every class and every custom property is prefixed, and there's a test that
fails if an unprefixed one appears in a Purelane stylesheet.

This bit me once in a way worth recording: rewriting the prototype's bare
element resets (`a { color: inherit }`, specificity 0-0-1) as `.pl-scope a`
raises them to 0-1-1, where they start *beating* component classes. Every
primary button quietly inherited the body ink. The fix is `:where()`, which
contributes zero specificity — the fidelity test caught it.

### The CSS port is a script, not a transcription

`tools/port-prototype-css.mjs` reads `reference/purelane-homepage.html` and
regenerates all seven stylesheets. Run it and you get the committed output
back. That means the port is reviewable — you can check *the rules I applied*
rather than diffing 62 KB of CSS by eye — and re-runnable if the prototype
changes.

62,796 B of prototype CSS became 30,145 B, mostly by dropping bonus-section
rules and the fourteen placeholder data URIs.

### Custom elements rather than section lifecycle events

`connectedCallback` and `disconnectedCallback` fire whenever the theme editor
injects or removes markup, which covers add, remove, reorder and duplicate
without wiring up a single `shopify:section:*` listener. Teardown is centralised
so timers and observers can't leak. The one place that does need the Shopify
events is the backdrop, because it stays mounted while its sibling sections come
and go.

---

## What the tests are for

136 tests, five files. They aren't decoration — they found ten real bugs while
I was writing them, and each of those is a thing that would otherwise have
reached you:

| Found | Bug |
|---|---|
| render | A filter inside a `{% render %}` argument silently swallows every argument after it. Cards were rendering with no `sizes` and no loading hint. |
| render | `{% for x in 'a,b' \| split: ',' %}` didn't split — the backdrop rendered one layer with `src="purelane-water-a,b,c,s.svg"`. |
| render | `forloop.parentloop` doesn't resolve inside a `{% liquid %}` block, so the hero LCP image never got `fetchpriority="high"`. |
| render | `products.product.regular_price` doesn't exist in Dawn; the real key is `products.product.price.regular_price`. |
| schema | Tier, combo and review blocks rendered without `block.shopify_attributes` — unselectable in the theme editor. |
| behaviour | The hero dots sit *outside* the stage element, but the component queried them from `this`, so on a real page it found none. |
| fidelity | `@media(max-width:760px){:root{--sec-y:22px}}` was dropped by the port, adding 12px to every mobile section gap. |
| fidelity | `.pl-scope a` outranked `.pl-btn-primary` — see above. |
| fidelity | Custom elements are `display:inline` by default; the hero stage was collapsing. |
| fidelity | Section spacing written as an inline style beat the mobile media query, discarding the tightening. |

The fidelity suite is the one I'd point at first. It loads the prototype and the
built sections side by side in Chromium and compares 41 components across 31
computed properties at 375, 768 and 1440. "Pixel accurate" is an assertion, and
the single intentional colour change is carried as an explicit deviation that's
asserted in both directions.

```bash
npm install && npm test
```

---

## What I'd do with more time

**In roughly the order I'd pick them up.**

1. **Actually run it.** Push to a dev store, seed the eight products, click
   through the editor. Everything here is verified offline; nothing beats the
   real thing, and I'd expect it to shake out two or three small things.
2. **Cart drawer.** Wire the add-to-cart forms into Dawn's `cart-notification`
   so adding doesn't reload the page, keeping the plain POST as the fallback.
3. **Real Core Web Vitals numbers.** I've done the structural work — LCP
   preload, lazy everything else, fonts self-hosted and subset, 21 KB of SVG
   moved out of the HTML, 33 KB of CSS dropped — but I haven't measured it on a
   real store. I'd want a Lighthouse run and a WebPageTest waterfall before
   claiming anything.
4. **`backdrop-filter` budget.** Sixteen uses plus twenty animated elements is a
   lot for a mid-range Android. I'd measure, then consider dropping the blur
   below a certain width rather than guessing.
5. **Visual regression screenshots.** The computed-style comparison catches
   property changes; it wouldn't catch a layout break that leaves properties
   intact. Component-level screenshot diffing would close that gap.
6. **The bonus sections**, reusing the card and section-head snippets, which is
   most of the work already.
7. **A metaobject seeding script**, alongside the definitions script, so a fresh
   store gets demo combos and reviews rather than empty sections.
8. **Split `purelane-shared.css`.** Right now every section loads it. Shopify
   dedupes the request, but the hero doesn't need the combo rail's rules. Worth
   it only if measurement says so.
