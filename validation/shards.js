/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  shards.js
  Division of the validators into shards, so that continuous integration can run the validation on several machines at the same time (validation/executors/tests.js --shard=<index>/<count>). Every validator is in exactly one shard, whatever the costs below say, so a new validator needs no change here or in the workflow.
*/

// CONSTANTS

/*
  Approximate seconds that a validator takes, for the validators that take much longer than the others. The values only balance the shards: a wrong or missing value makes one shard slower than it could be, and cannot remove a validator from the shards.
*/
const longCosts = {
  motion: 70,
  pauses: 25,
  textEntry: 15
};
// Approximate seconds that any other validator takes.
const usualCost = 5;

// FUNCTIONS

// Returns the shard that a specification such as 2/4 names, as {index, count} with the index starting at 1. Throws if the specification is invalid.
exports.parseShard = spec => {
  const parts = /^([1-9]\d*)\/([1-9]\d*)$/.exec(String(spec));
  const index = parts ? Number(parts[1]) : 0;
  const count = parts ? Number(parts[2]) : 0;
  if (! parts || index > count) {
    throw new Error(
      `Invalid shard ${spec}: use <index>/<count>, such as 2/4, with an index from 1 to the count`
    );
  }
  return {index, count};
};

/*
  Returns the validator IDs of one shard, in their original order.
  The validators are taken from the most to the least costly (and in the order of their IDs among those of equal cost), and each goes to the shard with the least cost so far (the first such shard if there are several). So the result depends on the set of IDs and not on their order, and the shards have about the same cost.
*/
exports.getShardIDs = (testIDs, index, count) => {
  const getCost = id => longCosts[id] || usualCost;
  // Sort the positions rather than the IDs, so each item of the list gets exactly one shard even if an ID were listed twice.
  const positions = testIDs.map((id, position) => position)
  .sort((a, b) => {
    const [idA, idB] = [testIDs[a], testIDs[b]];
    return getCost(idB) - getCost(idA) || (idA < idB ? -1 : idA > idB ? 1 : a - b);
  });
  const shardCosts = new Array(count).fill(0);
  const shardOf = new Array(testIDs.length);
  positions.forEach(position => {
    const lightest = shardCosts.indexOf(Math.min(...shardCosts));
    shardOf[position] = lightest;
    shardCosts[lightest] += getCost(testIDs[position]);
  });
  return testIDs.filter((id, position) => shardOf[position] === index - 1);
};
