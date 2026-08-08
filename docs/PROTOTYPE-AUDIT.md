# What I'd flag about the original file

Findings from reading `purelane-homepage.html` (1,716 lines, 148 KB) before
writing anything. Ordered by how much they'd cost you if they shipped.

Each one is either fixed in the build or explicitly left alone; both are noted.

---

## 1. The file renders light, not dark. Half the CSS is a decoy.

**The single most important thing in the file.** There are two `<style>`
blocks. The first is 52 KB of a dark "underwater" palette. The second, 10 KB, is
headed:

```
/* VERSION 2 - BRAND COLOURS (light)
   Same structure and geometry as V1. Palette returned to the
   Purelane guidelines: pale mint ground, #4b3a8f teal ink. */
```

It is not behind a media query, a class or a feature flag. It just comes second
and wins, redefining `:root` and 127 selectors. **The page renders light.**

If you skim the first style block and start building, you ship a dark site and
fail pixel accuracy completely. If you delete the first block as "superseded",
you lose every layout rule, because V2 only overrides colour — all geometry
still comes from V1.

**Fixed.** `tools/port-prototype-css.mjs` concatenates both blocks in source
order, which reproduces the browser's cascade exactly, then drops what the
five in-scope sections don't use. Both palettes survive in
`assets/purelane-tokens.css`, V2 second, so the resolved values are identical
to the original.

---

## 2. There is not a single `<img>` in the file

Every product visual is either one of fourteen base64 SVG data URIs bound
through CSS custom properties, or one of 68 inline `<svg>` blocks.

Worth separating those two, because they are not the same thing:

- The **data-URI ones are flat placeholder rectangles.** Decoded, `p-tap.svg`
  is six `<rect>`s. They are image slots, not artwork.
- The **inline ones are detailed bottle illustrations** with gradients.

So the design already distinguishes "here is where a product photo goes" from
"here is roughly what it looks like".

**Fixed.** Those slots become real Shopify product media with responsive
`srcset`, explicit dimensions, lazy loading everywhere except the hero LCP
candidate, and a placeholder path for products with no image. The 14 data URIs
are dropped entirely, which alone removes ~19 KB of CSS.

---

## 3. The eight-card product grid is four products, printed twice

Cards 1–4 and cards 5–8 are the same four products. Identical titles, identical
ratings, identical prices — "Tap cleaner & limescale remover, ★ 4.8 · 237
reviews, ₹200/₹299" appears twice. The only difference is that the first four
use the flat placeholder art and the second four use the detailed inline SVG.

It reads like someone pasted in a second art treatment to compare the two and
left both in.

**Consequence for the build:** don't treat "8" as a design decision about
inventory. It's a 4-product grid shown twice. The section renders a collection
with the count as a setting.

---

## 4. Duplicate DOM ids, including ones that actively break rendering

`cg`, `wf` and `wf2` are each defined twice — as SVG gradient ids, once in
water layer A and again in water layer B. Two elements sharing an id means the
second layer's `url(#wf)` resolves against the *first* layer's gradient. The
back half of the water effect is silently rendering with the wrong gradients.

Separately, the JavaScript reaches for `#hstage`, `#hdots`, `#heroProd` and
`#rot` via `getElementById`. In a theme, a merchant can add a section twice.
The second copy would be inert.

**Fixed.** The water layers are now separate asset files, so their ids are
scoped per file. All component lookups are rooted at the element instance.

---

## 5. Twelve `<button>` elements with no `type`

A `<button>` without a `type` defaults to `type="submit"`. On a static page
that's harmless. Inside a Shopify product form it submits the form — so a
carousel dot would add to cart.

**Fixed.** Every button declares its type, and there's a test asserting it.

---

## 6. "Add to cart" doesn't add to cart

It's a bare `<button class="btn btn-ghost btn-sm">Add to cart</button>`. No
form, no variant id, no availability state, no handler. Same for "Shop bundle",
which is an anchor to `#bundles` — a jump to another part of the same page.

**Fixed.** Real `POST /cart/add` forms that work with JavaScript disabled,
carrying the variant id, with the control disabled and relabelled when the
product is unavailable.

---

## 7. Every price, discount and saving is typed by hand

`₹200`, `₹299`, `33% off`, `You save ₹398`, `Save ₹249`, `3 products`, `Flat
₹166 per product`. On the combos card the same saving is stated twice — once in
the tray badge and once in the price row — which is two chances to disagree
with each other and a third to disagree with what the cart charges.

The rupee symbol is also hardcoded, so the page can't serve a second market.

**Fixed.** Prices come from the variant through `money`. Every percentage,
saving and count is derived. Nothing about money is typed anywhere.

---

## 8. The scroll-scene system cannot survive the theme editor

A fixed four-layer backdrop crossfades as you scroll. It's driven by
`data-scene="1".."4"` hardcoded onto each `<section>`, and:

```js
function pickScene() {
  for (var i = 0; i < zones.length; i++) {
    var z = zones[i], top = 0, el = z;
    while (el) { top += el.offsetTop; el = el.offsetParent; }   // every frame
    ...
  }
}
```

Two problems. The scene numbers are **positional** — they only mean anything if
sections appear in the order the designer wrote them, so reordering or deleting
one in the editor desynchronises the backdrop. And that `offsetTop`/
`offsetParent` walk is a forced synchronous layout per zone per scroll frame,
which is the most expensive thing you can do in a scroll handler.

**Fixed.** The backdrop is its own section; each section declares its own depth
as a setting; the backdrop discovers them at runtime. The scroll maths is
replaced by one `IntersectionObserver` with a `rootMargin` collapsing the
viewport to a band at its midline — the same test, resolved by the compositor,
with no layout reads and no scroll listener.

---

## 9. Nothing re-initialises, and the timers leak

The whole file is one IIFE that runs at load. `frame()` is called once. There
is no `shopify:section:load` handling, because there was no reason for there to
be. In the editor this means: a section added after load never animates (`.rv`
starts at `opacity: 0` and nothing ever adds `.in`, so **it stays invisible**),
and a section removed leaves its `setInterval` running against detached nodes
forever.

**Fixed.** Behaviour is custom elements, so `connectedCallback` and
`disconnectedCallback` cover add, remove, reorder and duplicate structurally.
`tests/behaviour.test.mjs` asserts each case.

---

## 10. Heading structure

`<h1>` is followed immediately by ten `<h5>` review card headings. Card
headings are `h3` in combos, `h4` in the shop grid and `h5` in reviews — three
different ranks for the same rank of thing, chosen by how big the text looked.

**Fixed.** Heading rank is a section setting, defaulting to a correct
structure. `tests/visual/a11y.test.mjs` fails on any skipped level.

---

## 11. Secondary text fails WCAG AA on contrast

`--paper-3` is `rgba(36,26,61,.56)`, which on the light ground resolves to
`#847f92`: **3.87:1**, under the 4.5:1 AA minimum for text this size. It's used
for every section eyebrow, the swipe hint, the combo fine print, the product
count, and every strikethrough compare-at price — so the entire secondary text
layer of the page fails.

**Fixed, and it is the one deliberate colour change in the build.** The alpha
goes to `.64`, resolving to `#6e6a80` at 5.0:1 — the smallest change that
clears AA. At 10–11px the difference is a shade; the design's intent, a quieter
grey-violet, is intact. `tests/visual/fidelity.test.mjs` carries it as an
explicit asserted deviation, so it can't silently regress in either direction.

---

## 12. A dead anchor

The section-progress rail links to `#voices`. There is no element with that id
anywhere in the file. Clicking that dot does nothing.

**Not fixed — out of scope.** The rail is site chrome, not one of the five
sections. Flagging it because it's the kind of thing that survives into
production and quietly annoys people.

---

## 13. Render-blocking webfonts

```html
<link href="https://fonts.googleapis.com/css2?family=Outfit...&family=Inter..." rel="stylesheet">
```

Two extra DNS lookups, two TLS handshakes, and a stylesheet on the critical
path before any text can paint.

**Fixed.** Self-hosted as theme assets. Worth noting what turned up: Google
serves both families as **variable** fonts, so the sixteen files you get back
for "four weights each" are four unique files repeated. Deduplicated, the
download goes from 705 KB to 176 KB, and only 79 KB actually loads for English
content because `latin-ext` is gated behind its own `unicode-range`.

(One thing self-hosting does *not* change: U+20B9, the rupee sign, is in no
Google Fonts subset for either family, so it falls back to a system face. The
prototype does the same, so this is unchanged rather than a regression.)

---

## 14. Continuous animation cost

Sixteen bubble elements on infinite `rise` animations, four parallax water
layers on infinite drifts, sixteen uses of `backdrop-filter`, and a `mousemove`
handler that writes transforms directly. `prefers-reduced-motion` is honoured
in JS but the CSS marquee and bubbles keep going.

**Partly fixed.** Reduced motion now covers the CSS animations too, including
a specific fix for the marquee: the blanket "collapse every animation to
0.01ms" approach is wrong for a marquee, because it teleports the track to its
end state (`translate3d(-50%)`) and leaves it parked half-scrolled with the
duplicate copy showing. It's removed outright and the rail made scrollable
instead. Bubble count is a setting, and bubbles are dropped entirely below
760px.

The `backdrop-filter` count is unchanged — it's load-bearing for the glass
look, which is the design.

---

## 15. The reviews marquee reads every review twice

The track holds ten cards; five are duplicates, needed so the `-50%` loop is
seamless. In the prototype they're plain content, so a screen reader announces
every review twice and a keyboard user tabs through both copies.

**Fixed.** The second pass is `aria-hidden` and `inert`. A test asserts exactly
half the cards are hidden.

---

## Things I deliberately did not change

- **The design.** Layout, spacing, type scale, colour and behaviour are ported
  verbatim; `tests/visual/fidelity.test.mjs` compares 41 components across 31
  computed properties against the original at 375, 768 and 1440 to prove it.
- **The 18 breakpoints**, which mix `min-width` and `max-width` with 760 and 900
  appearing as both. It's untidy, but rationalising them means moving pixels,
  and the brief is explicit that rebuilding it the way I'd have designed it is
  an automatic no.
- **`backdrop-filter` usage**, per above.
- **The bonus sections** — ingredients, pillars, proof, full range, why-bundles,
  categories, trust bar, signup, footer, nav, ticker, sticky CTA. Not built.
  Their CSS is dropped from the port rather than shipped dead.
