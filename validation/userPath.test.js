/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  userPath.test.js
  Unit tests of the conversion of the pauses of a recorded user path into acts. The userPath validator tests the performance of the other acts.
*/

// IMPORTS

const test = require('node:test');
const assert = require('node:assert/strict');
const {getUserPathActs} = require('../procs/userPath');
const {isValidJob} = require('../procs/job');

// CONSTANTS

const startUrl = 'https://example.com/';

// FUNCTIONS

// Returns the act that a wait action becomes.
const getWaitAct = timeout => getUserPathActs({
  startUrl, actions: [{type: 'wait', ... (timeout === undefined ? {} : {timeout})}]
})[1];

// TESTS

test('a recorded pause keeps its length', () => {
  assert.deepEqual(getWaitAct(2500), {
    type: 'state', which: 'idle', pause: 2500, what: 'pause 2500 ms'
  });
});

test('a recorded pause without a length lasts 1 second', () => {
  assert.equal(getWaitAct().pause, 1000);
});

test('a recorded pause of 0 stays 0', () => {
  assert.equal(getWaitAct(0).pause, 0);
});

test('a pause that is not a number of milliseconds is rejected', () => {
  ['soon', -1, {}].forEach(timeout => {
    assert.throws(() => getWaitAct(timeout), /Action 0 \(wait\): requires a timeout/);
  });
});

test('job validation accepts a numeric pause and rejects another', () => {
  const getJob = pause => ({
    id: 'a', what: 'a', strict: false, standard: 'only', device: {id: 'default', windowOptions: {}}, browserID: 'webkit',
    timeLimit: 10, creationTimeStamp: '250101T0000', executionTimeStamp: '250101T0000', sendReportTo: '',
    target: {what: 'a', url: startUrl}, sources: {},
    acts: [{type: 'launch'}, {... getWaitAct(500), pause}]
  });
  assert.equal(isValidJob(getJob(500)).isValid, true, isValidJob(getJob(500)).error);
  assert.equal(isValidJob(getJob('500')).isValid, false);
});
