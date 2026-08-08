# Data model

Every metafield and metaobject the Purelane sections read.

Machine-readable version: `shopify/definitions.json`.
To create them: `node tools/create-definitions.mjs` (see `docs/SETUP.md`).

---

## The principle

The brief says *"Products, prices, and content come from the platform, not your
Liquid. Where a native field doesn't exist, solve it properly."*

So the rule applied throughout: **if it's a number about money, it is derived,
never stored.** Every saving, percentage, per-unit price and product count on
this page is computed from real variant prices at render time. The prototype
typed all of them by hand, in some cases twice on the same card.

What *is* stored is editorial: which products make up a box, what to call it,
which one to promote.

---

## Product metafields

### `reviews.rating` — Rating · **standard**
### `reviews.rating_count` — Integer · **standard**

Deliberately the standard Shopify definitions, not a `purelane.*` namespace.
Judge.me, Loox, Okendo, Yotpo and Shopify's own review app all write here, and
Dawn's `card-product.liquid` already reads them. Installing a review app later
populates these cards with no theme change.

Enable them from **Settings → Custom data → Products → Add definition** and pick
them out of the standard list — don't hand-create them, or apps won't map onto
them.

Read by `snippets/purelane-rating.liquid`. With no rating set, the block renders
nothing at all rather than "★ 0.0 · 0 reviews".

### `purelane.badge` — Single line text (max 24)

The corner pill: "Best seller", "Top rated", "New". Hardcoded per card in the
prototype.

Resolution order in `snippets/purelane-badge.liquid`:

1. an explicit value passed by the section
2. **"Sold out" if the product is unavailable** — this deliberately beats the
   merchant's own label, because "Best seller" on an unbuyable product is worse
   than no badge
3. this metafield
4. automatic "New" inside the configured window
5. nothing — no empty pill

### `purelane.benefit` — Single line text (max 40)

The one-line description under a product thumbnail in a combo tray: "Cuts grease
instantly", "Melts hard water stains".

In the prototype this was written into the combo markup, so the same product
could be described differently in different boxes. On the product, it's written
once.

---

## Metaobjects

### `purelane_combo`

One box in the combos rail.

| Field | Type | Notes |
|---|---|---|
| `title` | single_line_text_field | required |
| `flag` | single_line_text_field | "Most popular" / "Best value". Optional |
| `bundle_product` | product_reference | **required** — price, compare-at and saving all come from here |
| `products` | list.product_reference | tray thumbnails; also drives the "3 products" count |
| `includes` | multi_line_text_field | the "Includes: …" paragraph |
| `featured` | boolean | promoted border + primary button |
| `cta_label` | single_line_text_field | |
| `cta_url` | url | leave empty to add the bundle product straight to cart |

Derived, never stored: the "You save ₹398" badge, the price row, the discount,
and the product count.

### `purelane_bundle_tier`

One "pick any N for a flat price" tier.

| Field | Type | Notes |
|---|---|---|
| `tag` | single_line_text_field | required — "Starter", "Most popular" |
| `quantity` | number_integer | required — the big number; also divides the price |
| `bundle_product` | product_reference | **required** — price and compare-at |
| `products` | list.product_reference | thumbnail cluster; >3 switches to the tighter five-up layout |
| `benefits` | list.single_line_text_field | the ticked list |
| `featured` | boolean | |
| `cta_label` | single_line_text_field | |
| `cta_url` | url | |

**On pricing.** A tier claims something about a *cart*, and Liquid cannot
enforce that. Three ways to handle it:

1. **A real bundle product per tier.** Price and saving come from Shopify and the
   tier is purchasable. This is what `bundle_product` is, and it's the default.
2. **Shopify Bundles or a Cart Transform Function**, for genuine mix-and-match
   where the customer chooses. Point `cta_url` at the builder.
3. A text field where the merchant types "₹499".

(3) is what the prototype implies, and it's the one thing here I refused to
build. A typed price next to a cart that charges something else is a support
ticket with a delay fuse. The per-product line is `price / quantity`, computed.

### `purelane_review`

A testimonial for the marquee.

| Field | Type | Notes |
|---|---|---|
| `title` | single_line_text_field | required |
| `body` | multi_line_text_field | required |
| `rating` | number_integer | 1–5; drives the stars and the calculated aggregate |
| `author` | single_line_text_field | defaults to "Verified buyer" |
| `product` | product_reference | shown after the author, "· Dishwash gel" |

Kept separate from `reviews.rating` on purpose: that's an aggregate score
written by an app, this is editorial pull-quote content chosen for the homepage.
They answer different questions.

The section's headline figure can be **calculated** from these entries rather
than typed, which keeps "4.8 from 8,000+ reviews" honest as entries are added
and removed.

---

## What is *not* a metafield

Worth stating, since the absence is a decision:

- **Section copy** — headings, eyebrows, ledes, button labels, fine print — are
  section settings. They belong to a placement, not to the catalogue.
- **Prices, savings, discounts, counts, per-unit maths** — all derived.
- **Backdrop depth, spacing, heading levels, autoplay speed** — section settings.
- **Which products appear in the grid** — a collection. That's what collections
  are, and it means merchandising happens where a merchant already merchandises.
