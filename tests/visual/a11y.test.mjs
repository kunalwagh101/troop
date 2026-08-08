/**
 * Accessibility, with axe-core in a real browser.
 *
 * The brief asks for "keyboard, focus states, contrast, reduced motion". The
 * first three are checked here against the rendered sections; reduced motion is
 * covered in tests/behaviour.test.mjs and by the CSS.
 *
 * The harness deliberately contains the awkward cases: a sold-out product, a
 * product with no image, a very long title, and the reviews marquee with its
 * duplicated track.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { launch } from './browser.mjs';
import { buildHarness } from './harness.mjs';

const require = createRequire(import.meta.url);
const AXE_SOURCE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

let browser;
let page;
let results;

beforeAll(async () => {
  const harnessFile = await buildHarness();
  browser = await launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();
  await page.goto(`file://${harnessFile}`, { waitUntil: 'load' });

  // Reveal elements start at opacity 0. Contrast cannot be judged on something
  // mid-fade, so put everything in its resting state first.
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  await page.evaluate(() =>
    document.querySelectorAll('.pl-rv').forEach((el) => el.classList.add('pl-in'))
  );

  await page.addScriptTag({ content: AXE_SOURCE });
  results = await page.evaluate(
    async (tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags } }),
    TAGS
  );
}, 180000);

afterAll(async () => {
  await browser?.close();
});

/** Readable failure output: rule, impact, and the offending markup. */
function describeViolations(violations) {
  return violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => ({
      target: n.target.join(' '),
      summary: n.failureSummary?.split('\n').slice(0, 3).join(' '),
    })),
  }));
}

describe('axe-core', () => {
  it('reports no WCAG 2.1 AA violations', () => {
    expect(describeViolations(results.violations)).toEqual([]);
  });

  it('actually checked a meaningful number of rules', () => {
    // Guards against a silently broken harness reporting a clean sweep of
    // nothing at all.
    expect(results.passes.length).toBeGreaterThan(15);
  });
});

describe('specific requirements from the brief', () => {
  it('gives every interactive control an accessible name', async () => {
    const unnamed = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('a[href], button, [role="tab"]')) {
        const text = (el.textContent || '').trim();
        const label = el.getAttribute('aria-label');
        const labelled = el.getAttribute('aria-labelledby');
        if (!text && !label && !labelled) out.push(el.outerHTML.slice(0, 120));
      }
      return out;
    });
    expect(unnamed).toEqual([]);
  });

  it('keeps the duplicated marquee track out of the accessibility tree', async () => {
    const counts = await page.evaluate(() => {
      const all = document.querySelectorAll('.pl-rcard').length;
      const hidden = document.querySelectorAll('.pl-rcard[aria-hidden="true"]').length;
      return { all, hidden };
    });
    // Exactly half the cards are the decorative duplicate.
    expect(counts.hidden).toBe(counts.all / 2);
  });

  it('exposes every focusable control to the keyboard', async () => {
    const unreachable = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('a[href], button:not([disabled])')) {
        // An element inside an inert or aria-hidden subtree must not be
        // focusable; everything else must be.
        const decorative = el.closest('[inert], [aria-hidden="true"]');
        if (decorative) continue;
        if (el.tabIndex < 0 && el.getAttribute('role') !== 'tab') {
          out.push(el.outerHTML.slice(0, 100));
        }
      }
      return out;
    });
    expect(unreachable).toEqual([]);
  });

  it('has a visible focus indicator on the scroll rails', async () => {
    const outline = await page.evaluate(() => {
      const rail = document.querySelector('.pl-revrail');
      rail.focus();
      const style = getComputedStyle(rail);
      return { width: style.outlineWidth, style: style.outlineStyle };
    });
    expect(outline.style).not.toBe('none');
    expect(parseFloat(outline.width)).toBeGreaterThan(0);
  });

  it('uses one h1 and no skipped heading levels inside the sections', async () => {
    const levels = await page.evaluate(() =>
      [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => Number(h.tagName[1]))
    );
    expect(levels.filter((l) => l === 1).length).toBe(1);

    const skips = [];
    for (let i = 1; i < levels.length; i += 1) {
      if (levels[i] - levels[i - 1] > 1) skips.push(`h${levels[i - 1]} -> h${levels[i]}`);
    }
    expect(skips).toEqual([]);
  });

  it('has no duplicate element ids', async () => {
    const duplicates = await page.evaluate(() => {
      const seen = new Map();
      for (const el of document.querySelectorAll('[id]')) {
        seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
      }
      return [...seen.entries()].filter(([, n]) => n > 1).map(([id]) => id);
    });
    expect(duplicates).toEqual([]);
  });
});
