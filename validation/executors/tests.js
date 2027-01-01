/*
  © 2022–2024 CVS Health and/or one of its affiliates. All rights reserved.
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  tests.js
  Validator for Testaro tests.
  Execution examples:
    npm run tests
    npm run tests -- --shard=2/4
  With --shard=<index>/<count> it validates one of <count> parts of the validators (validation/shards.js). The parts together are all the validators, so continuous integration runs them on separate machines at the same time.
*/

// IMPORTS

require('dotenv').config({quiet: true});
const fs = require('fs').promises;
const {spawn} = require('child_process');
const {getShardIDs, parseShard} = require('../shards');

// CONSTANTS

const ruleDir = `${__dirname}/../../testaro`;
const validatorDir = `${__dirname}/../tests/jobProperties`;
// Validators of features other than rules, run after the rule validators. A validator that is neither here nor named after a rule makes the validation fail, because it would otherwise never be run.
const featureValidatorIDs = ['checkpoint', 'checkpoint-browser', 'checkpoint-page', 'userPath', 'ruleSelection', 'alfaStyleLosses', 'nextAct', 'aslintRunner', 'shadowRoots', 'pauses', 'lateContent', 'lateContentNone', 'textEntry', 'ed11y', 'ed11y-page'];
// Maximum number of seconds allowed for the validation of one rule.
const ruleTimeLimit = 180;
/*
  Rules whose validations currently fail, with the reasons. They do not make
  the validation as a whole fail, so a failure of a healthy rule is blocking
  while these known failures are being repaired. When a repair makes a rule
  pass, it is to be removed from knownFailures.json.
*/
const knownFailures = require('../knownFailures.json');
// The shard to validate ({index, count}), or null if the arguments name none.
const shardPrefix = '--shard=';
const shardArg = process.argv.slice(2).find(arg => arg.startsWith(shardPrefix));
let shard = null;
if (shardArg) {
  try {
    shard = parseShard(shardArg.slice(shardPrefix.length));
  }
  // An invalid shard stops the validation, because validating nothing would look like a success.
  catch (error) {
    console.log(`######## Failure: ${error.message}`);
    process.exit(1);
  }
}

// FUNCTIONS

/*
  Validates one rule in a child process, so a defective rule cannot crash or
  hang the whole validation and so each job's browser processes are reaped.
  Returns whether the validation succeeded.
*/
const validateInChild = testID => new Promise(resolve => {
  const child = spawn(
    process.execPath, [`${__dirname}/test.js`, testID], {stdio: 'inherit'}
  );
  const timer = setTimeout(() => {
    console.log(`######## Failure: Validation of ${testID} timed out (${ruleTimeLimit}s)\n`);
    child.kill('SIGKILL');
  }, 1000 * ruleTimeLimit);
  child.on('close', code => {
    clearTimeout(timer);
    resolve(code === 0);
  });
  child.on('error', error => {
    clearTimeout(timer);
    console.log(`######## Failure: Validation of ${testID} could not start (${error.message})\n`);
    resolve(false);
  });
});

// OPERATION

// Get the names of the Testaro rule files and the validator files.
Promise.all([fs.readdir(ruleDir), fs.readdir(validatorDir)])
// When they arrive:
.then(async ([ruleFileNames, validatorFileNames]) => {
  // Get the rule IDs and the IDs of the rules with validators.
  // Rule modules are the JavaScript files in the rule directory, except the generated registry.
  const ruleIDs = ruleFileNames
  .filter(name => name.endsWith('.js') && name !== 'registry.js')
  .map(name => name.slice(0, -3));
  const validatorIDs = validatorFileNames
  .filter(name => name.endsWith('.json'))
  .map(name => name.slice(0, -5));
  // Returns the IDs of a rule's validators: its own, then any variants named <ruleID>-<variant>, such as one for a page that needs a job of its own.
  const getRuleValidatorIDs = ruleID => validatorIDs.filter(
    id => id === ruleID || id.startsWith(`${ruleID}-`)
  )
  .sort((a, b) => a.length - b.length || a.localeCompare(b));
  // Identify the rules without validators and the validators without rules.
  const unvalidatedIDs = ruleIDs.filter(id => ! getRuleValidatorIDs(id).length);
  const orphanIDs = validatorIDs.filter(
    id => ! ruleIDs.includes(id.split('-')[0]) && ! featureValidatorIDs.includes(id)
  );
  // Initialize the results.
  const failedIDs = [];
  const knownFailedIDs = [];
  const recoveredIDs = [];
  let validatedCount = 0;
  // Get the validators of each rule, and then the feature validators.
  const featureIDs = featureValidatorIDs.filter(id => validatorIDs.includes(id));
  const allTestIDs = ruleIDs
  .flatMap(getRuleValidatorIDs)
  .concat(featureIDs);
  // If a shard was named, limit the validation to it.
  const testIDs = shard ? getShardIDs(allTestIDs, shard.index, shard.count) : allTestIDs;
  if (shard) {
    console.log(
      `#### Shard ${shard.index} of ${shard.count}: ${testIDs.length} of ${allTestIDs.length} validators\n`
    );
  }
  // For each of them:
  for (const testID of testIDs) {
    // Validate the rule.
    console.log(`### Validating Testaro test ${testID}`);
    const succeeded = await validateInChild(testID);
    validatedCount++;
    if (succeeded && knownFailures[testID]) {
      recoveredIDs.push(testID);
    }
    else if (! succeeded) {
      (knownFailures[testID] ? knownFailedIDs : failedIDs).push(testID);
    }
  }
  // Report a summary.
  console.log('\n#### Validation summary');
  console.log(
    `Rules validated: ${validatedCount}${shard ? ` (shard ${shard.index} of ${shard.count}, of ${allTestIDs.length} in all)` : ''}`
  );
  console.log(`Rules failing validation: ${failedIDs.length + knownFailedIDs.length}`);
  if (failedIDs.length) {
    console.log(`  Failing rules: ${failedIDs.join(', ')}`);
  }
  if (knownFailedIDs.length) {
    console.log(`  Known-failing rules, not blocking: ${knownFailedIDs.join(', ')}`);
  }
  if (recoveredIDs.length) {
    console.log(
      `Warning - rules now passing; remove them from knownFailures.json: ${recoveredIDs.join(', ')}`
    );
  }
  if (unvalidatedIDs.length) {
    console.log(`Warning - rules without validators: ${unvalidatedIDs.join(', ')}`);
  }
  if (orphanIDs.length) {
    console.log(
      `######## Failure: Validators not run, because they are neither named after a rule nor in featureValidatorIDs (validation/executors/tests.js): ${orphanIDs.join(', ')}`
    );
  }
  // Make the validation failable by CI and other callers.
  process.exitCode = failedIDs.length || orphanIDs.length ? 1 : 0;
});
