/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  lateContent.test.js
  Unit tests of the waiting for late content (procs/lateContent.ts, and its job property in procs/config.ts) that need no browser. What the watch sees in a page is validated by the lateContent and lateContentNone validators.
*/

const test = require('node:test');
const assert = require('node:assert/strict');
const {getLateContentMs} = require('../procs/config');
const {getReplayWaitMs} = require('../procs/checkpoint');
const {awaitLateContent, getLateContentWaitMs, watchLateContent} = require('../procs/lateContent');

// Runs a function with LATE_CONTENT_MS set to a value or, if undefined, unset.
const withEnv = (value, run) => {
  const prior = process.env.LATE_CONTENT_MS;
  delete process.env.LATE_CONTENT_MS;
  if (value !== undefined) {
    process.env.LATE_CONTENT_MS = value;
  }
  try {
    run();
  }
  finally {
    delete process.env.LATE_CONTENT_MS;
    if (prior !== undefined) {
      process.env.LATE_CONTENT_MS = prior;
    }
  }
};
// Returns a page that records the arguments of the functions it runs, and throws if it is blocked.
const pageOf = ({isBlocked} = {}) => {
  const runs = [];
  return {
    runs,
    waitForLoadState: async () => {
      throw new Error('no load event');
    },
    evaluate: async (_, args) => {
      runs.push(args);
      if (isBlocked) {
        throw new Error('page blocked');
      }
    }
  };
};

test('a page is not watched unless the job or the environment asks for it', () => {
  withEnv(undefined, () => {
    [undefined, null, {}, {lateContentMs: 0}, {lateContentMs: -1}, {lateContentMs: '5000'}, {lateContentMs: Number.NaN}]
    .forEach(job => assert.equal(getLateContentMs(job), 0));
    assert.equal(getLateContentMs({lateContentMs: 5000}), 5000);
  });
});

test('the job overrides the environment, and both are limited', () => {
  withEnv('4000', () => {
    assert.equal(getLateContentMs({}), 4000);
    assert.equal(getLateContentMs({lateContentMs: 0}), 0);
    assert.equal(getLateContentMs({lateContentMs: 600000}), 30000);
  });
  withEnv('600000', () => assert.equal(getLateContentMs({}), 30000));
  withEnv('soon', () => assert.equal(getLateContentMs({}), 0));
});

test('a visit waits only if content came late, for that content, and within a limit', async () => {
  const kinds = {'IMG - src': 4};
  const none = pageOf();
  await awaitLateContent(none, null, kinds);
  await awaitLateContent(none, {readyMs: null, watchedMs: 5000}, kinds);
  assert.deepEqual(none.runs, []);
  const lateContent = {readyMs: 1750, watchedMs: 5000};
  const late = pageOf();
  await awaitLateContent(late, lateContent, kinds);
  assert.equal(late.runs.length, 1);
  assert.deepEqual(late.runs[0].awaitedKinds, kinds);
  assert.equal(late.runs[0].waitMs, getLateContentWaitMs(lateContent));
  assert.ok(late.runs[0].waitMs > 1750);
  assert.ok(late.runs[0].untilMs > 1750);
  await assert.doesNotReject(awaitLateContent(pageOf({isBlocked: true}), lateContent, kinds));
});

test('the time limits of test acts are extended by the wait at checkpoint 0 only', () => {
  const lateContent = {readyMs: 1750, watchedMs: 5000};
  const report = {
    acts: [{type: 'wait', startTime: 1000, endTime: 1300}],
    checkpoints: [{replay: [], lateContent}, {replay: [0]}, {replay: []}]
  };
  assert.equal(getReplayWaitMs(report, 0), getLateContentWaitMs(lateContent));
  assert.equal(getReplayWaitMs(report, 1), 5300);
  assert.equal(getReplayWaitMs(report, 2), 0);
  assert.equal(getReplayWaitMs({acts: [], checkpoints: [{replay: []}]}, 0), 0);
});

test('a page cannot make the waits longer than the watch of it took', async () => {
  const getWaitMs = async readyMs => {
    const watch = await watchLateContent(
      {isClosed: () => false, evaluate: async () => ({readyMs, kinds: {}})}, 5000
    );
    assert.ok(watch.lateContent.watchedMs < 1000);
    return getLateContentWaitMs(watch.lateContent);
  };
  assert.ok(await getWaitMs(1e12) < 2000);
  for (const readyMs of [Infinity, NaN, -5, 0, '9000', null, undefined]) {
    assert.equal(await getWaitMs(readyMs), 0);
  }
});

test('a page that closes while it is watched tells nothing', async () => {
  let closed = false;
  const page = {
    isClosed: () => closed,
    evaluate: async () => {
      closed = true;
      throw new Error('Target closed');
    }
  };
  assert.equal(await watchLateContent(page, 5000), null);
});
