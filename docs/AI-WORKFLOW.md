# AI workflow notes

What I delegated, where it let me down, and what I'd systematise if I had to do
twenty more of these.

---

## The shape of it

Roughly: **agents did the volume, I did the judgement, and tests were the
contract between the two.**

The work split into four kinds of task, and they behaved very differently.

### 1. Mechanical transformation — delegated completely, worked well

Porting 62 KB of CSS. Extracting fourteen base64 data URIs. Deduplicating font
files. Building a bucket-and-namespace pipeline.

The important move here was **writing a script instead of doing the edit.**
`tools/port-prototype-css.mjs` is the port. Asking an agent to "rewrite this CSS
with a `pl-` prefix" gets you 470 rules that are 97% right, and the 3% is
invisible until something looks wrong in a browser. Asking it to write a tool
that does the rewrite gets you something you can read the *rules* of, run
again, and test.

That distinction — **generate the transformer, not the output** — is the single
highest-leverage habit I have with agents on this kind of work. It converts an
unreviewable diff into a reviewable one.

### 2. Reading the source material — delegated, with verification

The prototype is 1,716 lines. I had agents inventory it: class lists, id
collisions, breakpoints, animation counts, which selectors appear in which
`<style>` block.

**The find that made the whole project work came out of this and nearly got
missed.** The file has two stylesheets; the second is a light palette that
unconditionally overrides the first. A summary of the file described the design
in the terms of the first block. Had I built from that summary, I'd have
shipped a dark site and failed pixel accuracy at the first glance.

I caught it because I'd asked for the raw bytes rather than a description, and
the `VERSION 2 - BRAND COLOURS (light)` comment was sitting there in the output.

The lesson isn't "AI got it wrong". It's that **summarisation is lossy in
exactly the places that matter**, because the thing that matters is usually the
surprising thing, and summaries smooth surprises out. For source material that
*is* the spec, I read the artifact.

### 3. Test writing — delegated heavily, and it paid for itself

136 tests. This is where agent leverage is most obviously worth it: tests are
verbose, repetitive, and their correctness is checkable by running them.

Ten real bugs came out of writing them (listed in `docs/BUILD-NOTES.md`).
Several were in code an agent had written and I had reviewed and thought was
fine — `forloop.parentloop` not resolving inside a `{% liquid %}` block, a
filter in a `{% render %}` argument silently swallowing every argument after
it. Those look correct. They read correct. They're wrong, and only execution
says so.

### 4. Judgement calls — not delegated

The bundle pricing model. Whether to use metaobjects or section blocks. Whether
to fix the contrast failure or reproduce it faithfully. Whether to rationalise
eighteen breakpoints.

These are all questions of the form "what does the client actually want here",
and they're underdetermined by the brief. An agent will answer them
confidently and plausibly, which is worse than not answering them, because a
confident wrong answer costs more to unpick than a blank.

---

## Where it failed me

**Plausible Liquid that isn't Liquid.** The most expensive failure mode by a
distance. Generated Liquid *reads* right and is subtly not:

```liquid
{%- render 'media', sizes: sizes | default: '80px', loading: loading -%}
```

A filter in a render argument. Looks completely normal. It silently discards
`loading` and everything after it. Similarly `{% for x in 'a,b' | split: ',' %}`,
which doesn't split. And `'now' | date: '%s' | minus: created_at | date: '%s'`,
which is not a valid filter chain.

None of these error. They render empty and move on. **You cannot review your
way to catching them** — the only defence is executing the template.

**Confident references to things that don't exist.** `products.product.regular_price`
was used in four places. It's exactly the key you'd expect Dawn to have. Dawn
has `products.product.price.regular_price`. Every one of those would have
rendered "translation missing" on a live storefront.

**Specificity blindness.** Rewriting `a { color: inherit }` as `.pl-scope a` is
the obvious mechanical move and it's wrong — it triples the specificity and
starts winning fights it used to lose. Nothing about the diff looks suspicious.
A computed-style comparison caught it in seconds.

**Fluent explanations of broken code.** Related and worth naming separately:
when I asked why something wasn't working, I'd sometimes get a confident,
well-structured, entirely wrong diagnosis. The tell is that it explains the
symptom without predicting anything new. I stopped asking "why is this broken"
and started asking for a probe that would distinguish two hypotheses.

---

## What I'd systematise for twenty more

**1. The test harness is the reusable asset, not the sections.**

`tests/support/shopify.mjs` — the offline Shopify Liquid emulator — took a
meaningful slice of the time and is 100% reusable. Every project after this one
gets template execution for free, which is the only thing that catches the
Liquid failure mode above. If I were doing twenty of these, this is the first
thing I'd extract into a package.

Critical design detail: **it throws on anything unimplemented.** A permissive
mock that returns empty for unknown filters would let exactly the bugs I'm
hunting pass silently.

**2. Prototype-to-theme is a pipeline, not a rewrite.**

Ingest the file → inventory it → port the CSS via generated tool → identify
component boundaries → generate sections → verify computed styles against the
original. Steps 1, 2, 3 and 6 are near-fully automatable and are most of the
hours. Step 4 is the judgement, step 5 is agent-heavy with review.

The computed-style comparison in particular generalises to *any* "make this
design real" job and is the thing that turns "looks right to me" into a
pass/fail. I'd build a small library that takes a selector map and produces the
report.

**3. A house checklist of Shopify-specific agent failure modes.**

Every one of these recurred more than once and each is now a test:

- filters in `{% render %}` / `{% for %}` arguments
- `forloop.parentloop` inside `{% liquid %}`
- invented translation keys
- `getElementById` in section JavaScript
- missing `block.shopify_attributes`
- unprefixed classes colliding with the base theme
- element-vs-class selector specificity when scoping

`tests/schema.test.mjs` is most of this already and is theme-agnostic. It ports
to the next project unchanged.

**4. Verify at the boundary the agent can't see.**

The pattern behind every bug found: agents reason about source, and these bugs
only exist at execution. So put the verification where source becomes
behaviour — render the template, run the component, measure the computed style.
Three checks, and between them they caught all ten.

**5. Do the read yourself, once.**

Twenty of these means twenty prototypes, and the temptation is to have an agent
summarise each. The two-stylesheet trap says don't. I'd budget fifteen minutes
of human attention per project on the raw artifact before any agent touches it.
That's five hours across twenty projects and it prevents at least one total
rebuild.

---

## Honest accounting

The agent leverage here was real and large — this is more work than I'd have
produced by hand in the time, particularly the test suite, and the CSS port
tool is better than what I'd have hand-written under pressure.

But the ratio isn't uniform. Roughly: near-total delegation on mechanical
transformation and test writing, close review on Liquid and component code,
none at all on the data model and the deviation decisions.

The failures clustered tightly and predictably: **anything where the code is
plausible but the runtime disagrees.** That's a solvable problem, and the
solution is executable verification rather than more careful reading. Which is
mostly what this repo is.
