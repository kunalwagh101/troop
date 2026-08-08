# Setup

Getting this running on a fresh development store. About twenty minutes.

---

## 1. Store and theme

1. Create a [Shopify Partner account](https://partners.shopify.com) (free) and a
   development store (free).
2. The store starts on Dawn. This repo **is** Dawn 15.5.0 with the Purelane
   sections added — the first commit is unmodified upstream Dawn, so
   `git diff dfd415e..HEAD` shows exactly what was added.

```bash
npm install -g @shopify/cli@latest
shopify theme dev --store your-store.myshopify.com
```

That serves the theme locally with hot reload. When you're ready:

```bash
shopify theme push --store your-store.myshopify.com --unpublished
```

## 2. Currency

The design prices in rupees. Under **Settings → Store details**, set the store
currency to INR so `money` renders `₹`. Nothing in the theme hardcodes a symbol,
so any currency works — the layout is just built around 3–4 digit prices.

## 3. Definitions

```bash
export SHOPIFY_STORE=your-store.myshopify.com
export SHOPIFY_ADMIN_TOKEN=shpat_...      # write_metafield_definitions, write_metaobject_definitions
node tools/create-definitions.mjs
```

`node tools/create-definitions.mjs --dry-run` first if you want to see what it
will do. It's safe to re-run; existing definitions are skipped.

Two of them are **standard** Shopify definitions and the script deliberately
doesn't create them — enable `reviews.rating` and `reviews.rating_count` from
the admin's standard definition list instead, so review apps map onto them
automatically. **Settings → Custom data → Products → Add definition → search
"rating"**.

Full data model: `docs/METAFIELDS.md`.

## 4. Products

Create at least eight products that suit a plant-based homecare brand. The
brief asks for three specific edge cases and each is a real branch in the card,
so include all three:

| Case | What to check |
|---|---|
| One **sold out** | Badge flips to "Sold out", button disabled, no cart form |
| One with **no image** | Placeholder in a box of the same aspect ratio, no layout shift |
| One with a **very long title** | Wraps, doesn't truncate, price row stays aligned |

Suggested set, matching the design's copy:

1. Tap cleaner & limescale remover
2. Kitchen cleaner, foaming
3. Copper, bronze & brass cleaner ← make this one **sold out**
4. Washing machine cleaner & descaler ← give this one **no image**
5. Natural herbal floor cleaner
6. Gentle hydrating liquid handwash
7. Non-toxic toilet cleaner
8. Organic dishwash liquid gel ← give this one a **very long title**

Set a `compare_at_price` above the price on each, or the savings and discount
badges have nothing to compute from.

Then add four **bundle products** — "Any 2 products", "Any 3 products", "Kitchen
essentials", "Complete home bundle" — priced at the bundle price with
`compare_at_price` set to the sum of the parts. These are what the hero slides,
combos and bundle tiers reference. Upload one image per included product to each
bundle product; the hero uses the first three as its bottles.

### Product images

The prototype's product art is placeholder rectangles, so there is nothing to
extract that would look like real photography. Use whatever you have. If you
want something quickly, `assets/purelane-water-*.svg` shows the shape the design
expects: portrait, roughly 0.64 aspect, subject bottom-aligned on transparent.

### Per-product fields

- **Card badge** (`purelane.badge`) — "Best seller", "Top rated", "New". Optional.
- **Benefit line** (`purelane.benefit`) — "Cuts grease instantly". Shown under
  the thumbnail in combo trays.
- **Rating / rating count** — set by hand for now, or install a review app.

## 5. Content

**Content → Metaobjects**, then create entries for:

- **Purelane combo** ×4 — the combos rail
- **Purelane bundle tier** ×3 — Starter (2), Most popular (3), Whole home (5)
- **Purelane review** ×5 — the marquee

Each combo and tier points at a bundle product for its price. Nothing about
money is typed.

## 6. Wire up the homepage

`templates/index.json` already composes all six sections in the right order with
the right backdrop depths. You need to:

1. Open the theme editor.
2. On **Purelane product grid**, pick a collection.
3. On each **hero slide**, pick its bundle product.
4. On each **combo**, **tier** and **review** block, pick its metaobject.

That's all the wiring — everything else is set.

## 7. Check it

```bash
npm install
npm test
```

136 tests: Liquid render, schema validity, editor lifecycle in jsdom, computed
styles against the original prototype in Chromium at three widths, and axe-core
at WCAG 2.1 AA.

To re-run the CSS port after changing anything in `reference/`:

```bash
node tools/port-prototype-css.mjs reference/purelane-homepage.html
```

---

## Notes

**Adding the backdrop to other templates.** It's a section, so drop it on any
template. Position in the section list doesn't matter — it's `position: fixed`.
Each section chooses its own depth under **Backdrop depth**.

**Two heroes on one page** works. So does removing a section, reordering, and
duplicating. That's the point of the custom-element approach and it's covered by
`tests/behaviour.test.mjs`.

**Turning things off for performance.** The backdrop has switches for the water
layers and the bubble count. Bubbles are already dropped below 760px and under
`prefers-reduced-motion`.
