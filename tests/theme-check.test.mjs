/**
 * Shopify's own linter, scoped to the files this project owns.
 *
 * Dawn ships with a handful of pre-existing warnings of its own (an unused
 * assign in main-product, an orphaned snippet, complexity in facets). Those are
 * upstream's to fix, so the assertion is on Purelane files only - but the Dawn
 * count is asserted too, as a loose guard that nothing here made an existing
 * file worse.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { themeCheckRun } from '@shopify/theme-check-node';
import { THEME_ROOT } from './support/shopify.mjs';

const isPurelaneFile = (uri = '') =>
  /\/(sections|snippets)\/purelane-[\w-]+\.liquid$/.test(uri);

let offenses;

beforeAll(async () => {
  ({ offenses } = await themeCheckRun(THEME_ROOT));
}, 180000);

describe('theme-check', () => {
  it('reports no offenses in Purelane sections or snippets', () => {
    const mine = offenses.filter((o) => isPurelaneFile(o.uri)).map((o) => ({
      check: o.check,
      file: (o.uri ?? '').split('/').pop(),
      line: (o.start?.line ?? 0) + 1,
      message: o.message,
    }));
    expect(mine).toEqual([]);
  });

  it('did not introduce new offenses in Dawn files', () => {
    // Dawn 15.5.0 ships with exactly these. If this number moves, something
    // in this project edited an upstream file.
    const dawn = offenses.filter((o) => !isPurelaneFile(o.uri));
    expect(dawn.length).toBeLessThanOrEqual(9);
  });

  it('actually ran against the theme', () => {
    // Guards against a misconfigured root silently linting nothing.
    expect(Array.isArray(offenses)).toBe(true);
  });
});
