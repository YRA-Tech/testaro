/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  ariaSnapshot.test.js
  Unit tests of getAriaSnapshot (procs/catalog.ts), which made every job with a frameset target hang (#262): it snapshotted page.locator('body'), a frameset document has no body element, and with default timeouts disabled the locator waited for one without end. The first tests use a stand-in page and need no browser. The others open real documents in Chromium, and are skipped where Playwright's Chromium is not installed, as in the unit job of CI.
*/

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const {chromium} = require('playwright');
const {ariaSnapshotTimeLimit, getAriaSnapshot} = require('../procs/catalog');

// Returns a stand-in page whose body-or-frameset locator matches count elements, and a record
// of the selectors located and the options of each snapshot.
const standInPage = (count, snapshot = () => Promise.resolve('- snapshot')) => {
  const calls = {selectors: [], options: []};
  const locatorOf = selector => ({
    count: async () => (selector === 'body, frameset' ? count : 1),
    first: () => locatorOf(`${selector} >> first`),
    ariaSnapshot: options => {
      calls.selectors.push(selector);
      calls.options.push(options);
      return snapshot();
    }
  });
  return {page: {locator: locatorOf}, calls};
};

test('a document with a body or a frameset is snapshotted from the first of them, with a time limit', async () => {
  const {page, calls} = standInPage(1);
  assert.equal(await getAriaSnapshot(page), '- snapshot');
  assert.deepEqual(calls.selectors, ['body, frameset >> first']);
  assert.deepEqual(calls.options, [{timeout: ariaSnapshotTimeLimit}]);
  assert.ok(ariaSnapshotTimeLimit > 0);
});

test('a document with neither is snapshotted from its root element, with a time limit', async () => {
  const {page, calls} = standInPage(0);
  await getAriaSnapshot(page);
  assert.deepEqual(calls.selectors, [':root']);
  assert.deepEqual(calls.options, [{timeout: ariaSnapshotTimeLimit}]);
});

test('a snapshot that fails or times out gives an empty snapshot', async () => {
  const {page} = standInPage(1, () => Promise.reject(new Error('Timeout 60000ms exceeded.')));
  assert.equal(await getAriaSnapshot(page), '');
});

// Whether Playwright's Chromium is installed here.
const hasChromium = (() => {
  try {
    return fs.existsSync(chromium.executablePath());
  }
  catch {
    return false;
  }
})();

test('real documents in Chromium', {skip: hasChromium ? false : 'Chromium is not installed'}, async t => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    // As launch sets it, so that a locator without a match would wait without end.
    context.setDefaultTimeout(0);
    const page = await context.newPage();
    // Fails a snapshot that takes much longer than the page needs, rather than waiting.
    const promptly = async promise => {
      let timer;
      const limit = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('still waiting after 10 s')), 10000);
      });
      try {
        return await Promise.race([promise, limit]);
      }
      finally {
        clearTimeout(timer);
      }
    };
    await t.test('a frameset document, which has no body, is snapshotted without waiting', async () => {
      await page.setContent(
        '<html><frameset cols="50%,50%"><frame src="about:blank"><frame src="about:blank"></frameset></html>'
      );
      assert.equal(await page.locator('body').count(), 0);
      assert.equal(await promptly(getAriaSnapshot(page)), '- iframe\n- iframe');
    });
    await t.test('an ordinary page gets the snapshot of its body, as before', async () => {
      await page.setContent('<html><body><h1>Title</h1><p>Text <a href="#x">link</a></p></body></html>');
      assert.equal(await promptly(getAriaSnapshot(page)), await page.locator('body').ariaSnapshot());
    });
    await t.test('an SVG document is snapshotted from its root without waiting (last: a page cannot be set after it)', async () => {
      await page.goto(
        'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="A circle"><circle r="9"/></svg>'
      );
      assert.equal(await page.locator('body, frameset').count(), 0);
      assert.match(await promptly(getAriaSnapshot(page)), /A circle/);
    });
  }
  finally {
    await browser.close();
  }
});
