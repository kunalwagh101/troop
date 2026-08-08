import { chromium } from 'playwright';

/**
 * The container ships a pre-installed Chromium (build 1194) that does not match
 * the build our playwright package expects, so we point at it explicitly rather
 * than downloading a second copy. PLAYWRIGHT_CHROMIUM_PATH overrides for CI.
 */
export const CHROMIUM_PATH =
  process.env.PLAYWRIGHT_CHROMIUM_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';

export function launch(opts = {}) {
  return chromium.launch({ executablePath: CHROMIUM_PATH, ...opts });
}
