/*
  © 2026 Jonathan Robert Pool.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  launchRefusal.test.js
  Unit tests of the classification of refusals, the masking of IP addresses in refusal data, and the navigation options and job validation that govern retries after refusals (#252). They need no browser. The header sets are those of the jobs reported in #252.
*/

const test = require('node:test');
const assert = require('node:assert/strict');
const {classifyRefusal, maskIPAddresses} = require('../procs/launch');
const {getNavigation} = require('../procs/config');
const {isValidJob} = require('../procs/job');

// Header sets of 403 responses from the jobs of #252, reduced to the headers that matter.
const ewgHeaders = {
  'cf-mitigated': 'challenge',
  'cf-ray': 'a68f5229a96399c2-SEA',
  server: 'cloudflare'
};
const fairVoteHeaders = {
  'cf-ray': 'a8c-example-SEA',
  server: 'cloudflare',
  'server-timing': 'a8c-cdn, dc;desc=sea'
};
const cvsHeaders = {
  server: 'AkamaiGHost',
  'x-akamai-transformed': '9 - 0 pmb=mRUM,2',
  'x-req': 'c=www.cvs.com-blocks-ui;d=desktop-safari'
};
// Returns a minimal valid job.
const validJob = () => ({
  id: 'j1',
  strict: true,
  standard: 'only',
  device: {id: 'default'},
  browserID: 'chromium',
  creationTimeStamp: '261213T1200',
  executionTimeStamp: '261213T1200',
  target: {what: 'Example', url: 'https://example.com/'},
  sources: {},
  acts: [{type: 'launch', which: 'chromium', url: 'https://example.com/', what: 'Example'}]
});

test('a Cloudflare challenge is classified as cloudflareChallenge', () => {
  assert.equal(classifyRefusal(ewgHeaders), 'cloudflareChallenge');
});

test('a Cloudflare refusal without a challenge is classified as cloudflareBlock', () => {
  assert.equal(classifyRefusal(fairVoteHeaders), 'cloudflareBlock');
  assert.equal(classifyRefusal({'cf-ray': 'abc-SEA'}), 'cloudflareBlock');
  assert.equal(classifyRefusal({server: 'Cloudflare'}), 'cloudflareBlock');
});

test('an Akamai refusal is classified as akamai', () => {
  assert.equal(classifyRefusal(cvsHeaders), 'akamai');
});

test('a refusal with no known edge platform is classified as other', () => {
  assert.equal(classifyRefusal({}), 'other');
  assert.equal(classifyRefusal({server: 'nginx'}), 'other');
});

test('IPv4 and IPv6 addresses are masked and other text is kept', () => {
  assert.equal(
    maskIPAddresses('Your IP: 203.0.113.7. Ray ID: a68f5229a96399c2'),
    'Your IP: [IP]. Ray ID: a68f5229a96399c2'
  );
  assert.equal(maskIPAddresses('Your IP: 2001:db8::1 was blocked'), 'Your IP: [IP] was blocked');
  assert.equal(maskIPAddresses('Reference #18.4f2a3e17.1797118443'), 'Reference #18.4f2a3e17.1797118443');
  assert.equal(maskIPAddresses('Access denied'), 'Access denied');
});

test('the new navigation options default to the earlier behavior', () => {
  const navigation = getNavigation(validJob());
  assert.equal(navigation.skipAfterBlockedActs, 0);
  assert.equal(navigation.carryRelaxedWait, false);
});

test('a job can set the new navigation options', () => {
  const navigation = getNavigation({
    ...validJob(), navigation: {skipAfterBlockedActs: 2, carryRelaxedWait: true}
  });
  assert.equal(navigation.skipAfterBlockedActs, 2);
  assert.equal(navigation.carryRelaxedWait, true);
});

test('a job with well-formed new navigation options is valid', () => {
  const job = {...validJob(), navigation: {skipAfterBlockedActs: 0, carryRelaxedWait: false}};
  assert.deepEqual(isValidJob(job), {isValid: true});
});

test('a job with malformed new navigation options is invalid', () => {
  for (const navigation of [
    {skipAfterBlockedActs: -1},
    {skipAfterBlockedActs: 1.5},
    {skipAfterBlockedActs: '2'},
    {carryRelaxedWait: 'true'}
  ]) {
    assert.equal(isValidJob({...validJob(), navigation}).isValid, false, JSON.stringify(navigation));
  }
});
