/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  scope.test.js
  Unit tests of the changed subtrees of a checkpoint (getStructureDiff and getChangedRoots in procs/scope.ts) where the change is in an open shadow root. The path of an element in a shadow root has a step for the shadow root (/html/body/x-card[1]/#shadow-root/a[1]), so it is not an XPath and has no CSS selector (#267). A changed-scope test act gets the outermost shadow host as its root instead. They need no browser.
*/

const test = require('node:test');
const assert = require('node:assert/strict');
const {getChangedRoots, getLightPathID, getStructureDiff} = require('../procs/scope');

// Returns a report with the catalog entries of two checkpoints: [pathID, startTag] pairs.
const reportOf = (before, after) => {
  const catalog = {};
  let index = 0;
  [before, after].forEach((entries, checkpoint) => {
    entries.forEach(([pathID, startTag]) => {
      catalog[index++] = {pathID, startTag, text: '', checkpoint};
    });
  });
  return {catalog, checkpoints: [{}, {}], acts: []};
};
// The entries of a page with two cards, each with a shadow root, the second inside a section.
const page = [
  ['/html', '<html>'],
  ['/html/body', '<body>'],
  ['/html/body/main[1]', '<main>'],
  ['/html/body/main[1]/x-card[1]', '<x-card>'],
  ['/html/body/main[1]/x-card[1]/#shadow-root/div[1]', '<div>'],
  ['/html/body/main[1]/section[1]', '<section>'],
  ['/html/body/main[1]/section[1]/x-card[1]', '<x-card>'],
  ['/html/body/main[1]/section[1]/x-card[1]/#shadow-root/div[1]', '<div>']
];

test('the light path of an element is its own, or that of its outermost shadow host', () => {
  assert.equal(getLightPathID('/html/body/main[1]/p[2]'), '/html/body/main[1]/p[2]');
  assert.equal(
    getLightPathID('/html/body/main[1]/x-card[1]/#shadow-root/div[1]/a[1]'),
    '/html/body/main[1]/x-card[1]'
  );
  assert.equal(
    getLightPathID('/html/body/x-card[1]/#shadow-root/div[1]/x-pill[1]/#shadow-root/a[1]'),
    '/html/body/x-card[1]'
  );
});

test('an element added in a shadow root is a change, and its root is the shadow host', () => {
  const added = '/html/body/main[1]/x-card[1]/#shadow-root/div[1]/a[1]';
  const report = reportOf(page, [...page, [added, '<a href="#new">']]);
  assert.deepEqual(getStructureDiff(report, 0, 1).roots, [added]);
  const scope = getChangedRoots(report, 1);
  assert.equal(scope.applied, true);
  assert.deepEqual(scope.pathIDs, ['/html/body/main[1]/x-card[1]']);
  assert.deepEqual(scope.roots, ['html > body > main:nth-of-type(1) > x-card:nth-of-type(1)']);
});

test('an element removed from a shadow root gives the nearest element that is left, then the host', () => {
  const report = reportOf(page, page.filter(([pathID]) => ! pathID.endsWith('x-card[1]/#shadow-root/div[1]')));
  // Each removed div was the only child of its shadow root, so its shadow host stands for it.
  assert.deepEqual(getStructureDiff(report, 0, 1).roots, [
    '/html/body/main[1]/section[1]/x-card[1]',
    '/html/body/main[1]/x-card[1]'
  ]);
});

test('hosts that take the place of roots are collapsed to the outermost', () => {
  const report = reportOf(page, [
    ...page.map(([pathID, startTag]) => [
      pathID, pathID === '/html/body/main[1]/section[1]' ? '<section class="open">' : startTag
    ]),
    ['/html/body/main[1]/section[1]/x-card[1]/#shadow-root/div[1]/a[1]', '<a href="#new">'],
    ['/html/body/main[1]/x-card[1]/#shadow-root/div[1]/a[1]', '<a href="#new">'],
    ['/html/body/main[1]/x-card[1]/#shadow-root/div[1]/a[2]', '<a href="#newer">']
  ]);
  const scope = getChangedRoots(report, 1);
  assert.equal(scope.applied, true);
  // The two links of the first card give one host; the host in the changed section is within that section.
  assert.deepEqual(scope.pathIDs, ['/html/body/main[1]/section[1]', '/html/body/main[1]/x-card[1]']);
  assert.equal(scope.commonRoot, 'html > body > main:nth-of-type(1)');
});

test('a change outside shadow roots gets the same roots as before', () => {
  const report = reportOf(page, [...page, ['/html/body/main[1]/p[1]', '<p>']]);
  const scope = getChangedRoots(report, 1);
  assert.deepEqual(scope.pathIDs, ['/html/body/main[1]/p[1]']);
  assert.deepEqual(scope.roots, ['html > body > main:nth-of-type(1) > p:nth-of-type(1)']);
});
