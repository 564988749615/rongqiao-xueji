'use strict';
// The one place browser checks locate Playwright: $PLAYWRIGHT_MODULE, then a normal install,
// then the bundled Codex runtime used on the maintainer's machine.
const candidates = [
  process.env.PLAYWRIGHT_MODULE,
  'playwright',
  '/Users/zkw/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
].filter(Boolean);

for (const candidate of candidates) {
  try {
    module.exports = require(candidate);
    return;
  } catch (_) {
    /* try the next location */
  }
}
throw new Error('Playwright not found. Install it (npm i playwright) or set PLAYWRIGHT_MODULE.');
