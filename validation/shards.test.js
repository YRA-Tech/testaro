/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  shards.test.js
  Unit tests of the division of the validators into shards (validation/shards.js). They need no browser. Continuous integration runs the validation as shards on separate machines, so a validator that no shard runs would stop being checked without any failure; these tests are the guard against that, with the validators that exist now and with ones added later.
*/

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {getShardIDs, parseShard} = require('./shards');

// The validators that exist, in the order of their file names.
const validatorIDs = fs.readdirSync(`${__dirname}/tests/jobProperties`)
.filter(name => name.endsWith('.json'))
.map(name => name.slice(0, -5));

// Returns all the shards of a list.
const getShards = (testIDs, count) => Array.from(
  {length: count}, (unused, index) => getShardIDs(testIDs, index + 1, count)
);

test('the shards together are the whole list, with nothing twice', () => {
  for (const testIDs of [validatorIDs, [...validatorIDs, 'newRule', 'newRule-variant'], ['only'], []]) {
    for (let count = 1; count <= 8; count++) {
      const shards = getShards(testIDs, count);
      assert.deepEqual(shards.flat().sort(), [...testIDs].sort(), `${testIDs.length} IDs, ${count} shards`);
    }
  }
});

test('an ID that is listed twice is run twice', () => {
  const shards = getShards(['a', 'b', 'a', 'motion', 'a'], 3);
  assert.deepEqual(shards.flat().sort(), ['a', 'a', 'a', 'b', 'motion']);
});

test('a shard keeps the order of the list', () => {
  for (const shard of getShards(validatorIDs, 4)) {
    assert.deepEqual(shard, validatorIDs.filter(id => shard.includes(id)));
  }
});

test('the shard of a validator does not depend on the order of the list', () => {
  const reversed = [...validatorIDs].reverse();
  getShards(validatorIDs, 4).forEach((shard, index) => {
    assert.deepEqual([...getShardIDs(reversed, index + 1, 4)].sort(), [...shard].sort());
  });
});

test('one shard is the whole list in its order', () => {
  assert.deepEqual(getShardIDs(validatorIDs, 1, 1), validatorIDs);
});

test('a long validator has fewer validators with it', () => {
  const testIDs = ['motion', ...Array.from({length: 60}, (unused, index) => `rule${index}`)];
  const shards = getShards(testIDs, 4);
  const longShard = shards.find(shard => shard.includes('motion'));
  assert.ok(shards.every(shard => shard === longShard || shard.length > longShard.length + 5));
});

test('a shard specification is an index from 1 to the count', () => {
  assert.deepEqual(parseShard('2/4'), {index: 2, count: 4});
  assert.deepEqual(parseShard('1/1'), {index: 1, count: 1});
  assert.deepEqual(parseShard('12/12'), {index: 12, count: 12});
  for (const spec of ['0/4', '5/4', '1/0', '4', '', '2/4/6', '1.5/4', '-1/4', 'a/b', ' 2/4', undefined]) {
    assert.throws(() => parseShard(spec), /Invalid shard/, String(spec));
  }
});
