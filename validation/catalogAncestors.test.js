/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  catalogAncestors.test.js
  Unit tests of the job property catalogAncestors (pruneCatalog and pruneCheckpoint in procs/catalog.ts). When it is true, the pruned catalog also keeps the ancestors of the entries it keeps, so that a report shows the elements that contain each reported element. They need no browser.
*/

const test = require('node:test');
const assert = require('node:assert/strict');
const {pruneCatalog, pruneCheckpoint} = require('../procs/catalog');

// Returns a catalog entry.
const entry = (pathID, checkpoint = 0, extra = {}) => ({
  tagName: pathID.split('/').pop().replace(/\[\d+\]$/, '').toUpperCase(),
  pathID,
  checkpoint,
  ...extra
});

// Returns a report whose test acts cite the given catalog indexes, by checkpoint.
const reportOf = (catalog, citations, jobProperties = {}) => ({
  ...jobProperties,
  catalog,
  catalogNextIndex: Object.keys(catalog).length,
  pathIDs: {},
  acts: Object.entries(citations).map(([checkpoint, indexes]) => ({
    type: 'test',
    which: 'axe',
    checkpoint: Number(checkpoint),
    result: {standardResult: {instances: indexes.map(catalogIndex => ({catalogIndex}))}}
  }))
});

// Returns a catalog of one page: a paragraph three steps below body, its siblings and cousins.
const pageCatalog = () => ({
  0: entry('/html'),
  1: entry('/html/head[1]'),
  2: entry('/html/body'),
  3: entry('/html/body/main[1]'),
  4: entry('/html/body/main[1]/section[1]'),
  5: entry('/html/body/main[1]/section[1]/p[1]'),
  6: entry('/html/body/main[1]/section[1]/p[2]'),
  7: entry('/html/body/footer[1]'),
  8: entry('/html/body/footer[1]/a[1]')
});

test('without catalogAncestors, the catalog keeps only the cited entries', () => {
  const report = reportOf(pageCatalog(), {0: ['6']});
  pruneCatalog(report);
  assert.deepEqual(Object.keys(report.catalog), ['6']);
});

test('catalogAncestors false is the same as no catalogAncestors', () => {
  const report = reportOf(pageCatalog(), {0: ['6']}, {catalogAncestors: false});
  pruneCatalog(report);
  assert.deepEqual(Object.keys(report.catalog), ['6']);
});

test('with catalogAncestors, a cited entry keeps every ancestor and nothing else', () => {
  const report = reportOf(pageCatalog(), {0: ['6']}, {catalogAncestors: true});
  pruneCatalog(report);
  assert.deepEqual(Object.keys(report.catalog), ['0', '2', '3', '4', '6']);
});

test('an ancestor of two cited entries is kept once', () => {
  const report = reportOf(pageCatalog(), {0: ['5', '8']}, {catalogAncestors: true});
  pruneCatalog(report);
  assert.deepEqual(Object.keys(report.catalog), ['0', '2', '3', '4', '5', '7', '8']);
});

test('an ancestor the catalog lacks is skipped and those above it are kept', () => {
  const catalog = pageCatalog();
  delete catalog[3];
  const report = reportOf(catalog, {0: ['6']}, {catalogAncestors: true});
  pruneCatalog(report);
  assert.deepEqual(Object.keys(report.catalog), ['0', '2', '4', '6']);
});

test('the cited html element has no ancestor to keep', () => {
  const report = reportOf(pageCatalog(), {0: ['0']}, {catalogAncestors: true});
  pruneCatalog(report);
  assert.deepEqual(Object.keys(report.catalog), ['0']);
});

test('the ancestors of a heading kept for a cited entry are kept', () => {
  const catalog = pageCatalog();
  catalog[9] = entry('/html/body/aside[1]');
  catalog[10] = entry('/html/body/aside[1]/h2[1]');
  catalog[6].headingIndex = '10';
  const report = reportOf(catalog, {0: ['6']}, {catalogAncestors: true});
  pruneCatalog(report);
  assert.deepEqual(Object.keys(report.catalog), ['0', '2', '3', '4', '6', '9', '10']);
});

test('a cited entry of a later checkpoint keeps the ancestors of its own checkpoint', () => {
  const catalog = {
    0: entry('/html', 0),
    1: entry('/html/body', 0),
    2: entry('/html/body/div[1]', 0),
    3: entry('/html', 1),
    4: entry('/html/body', 1),
    5: entry('/html/body/div[1]', 1),
    6: entry('/html/body/div[1]/button[1]', 1)
  };
  const report = reportOf(catalog, {1: ['6']}, {catalogAncestors: true});
  pruneCatalog(report);
  assert.deepEqual(Object.keys(report.catalog), ['3', '4', '5', '6']);
});

test('pruneCheckpoint keeps the ancestors of the cited entries of its checkpoint', () => {
  const catalog = {
    0: entry('/html', 0),
    1: entry('/html/body', 0),
    2: entry('/html/body/nav[1]', 0),
    3: entry('/html/body/nav[1]/a[1]', 0),
    4: entry('/html/body/nav[1]/a[2]', 0),
    5: entry('/html', 1)
  };
  const report = reportOf(catalog, {0: ['3']}, {catalogAncestors: true});
  report.pathIDs = {0: {}, 1: {}};
  const prunedCount = pruneCheckpoint(report, 0);
  assert.equal(prunedCount, 1);
  assert.deepEqual(Object.keys(report.catalog), ['0', '1', '2', '3', '5']);
  assert.equal(report.pathIDs[0], undefined);
});

test('pruneCheckpoint without catalogAncestors keeps only the cited entries of its checkpoint', () => {
  const catalog = {
    0: entry('/html', 0),
    1: entry('/html/body', 0),
    2: entry('/html/body/nav[1]/a[1]', 0),
    3: entry('/html', 1)
  };
  const report = reportOf(catalog, {0: ['2']});
  const prunedCount = pruneCheckpoint(report, 0);
  assert.equal(prunedCount, 2);
  assert.deepEqual(Object.keys(report.catalog), ['2', '3']);
});

test('with catalogAncestors, an entry in a shadow root keeps its shadow host and the ancestors of both (#267)', () => {
  const catalog = {
    0: entry('/html'),
    1: entry('/html/body'),
    2: entry('/html/body/main[1]'),
    3: entry('/html/body/main[1]/x-card[1]'),
    4: entry('/html/body/main[1]/x-card[1]/#shadow-root/div[1]'),
    5: entry('/html/body/main[1]/x-card[1]/#shadow-root/div[1]/a[1]'),
    6: entry('/html/body/main[1]/x-card[1]/#shadow-root/div[2]'),
    7: entry('/html/body/main[1]/x-card[2]')
  };
  const report = reportOf(catalog, {0: ['5']}, {catalogAncestors: true});
  pruneCatalog(report);
  // The step for the shadow root is not an element and has no entry; the steps above it are kept.
  assert.deepEqual(Object.keys(report.catalog), ['0', '1', '2', '3', '4', '5']);
});
