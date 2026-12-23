/*
  © 2023–2025 CVS Health and/or one of its affiliates. All rights reserved.
  © 2026 Jeff Witt.
  © 2025–2026 Jonathan Robert Pool.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  testaro
  Implements the Testaro evaluative rules.
*/

// IMPORTS

// Shared configuration for timeout multiplier.
import type {Page} from 'playwright';
import {getReplayWaitMs} from '../procs/checkpoint';
import {applyMultiplier, ruleLaunchRetries} from '../procs/config';
import {browserClose, launch, preparePage} from '../procs/launch';
// Function to get an empty standard result.
import {getStandardResult} from '../procs/standard';
import {ruleModules} from '../testaro/registry';
import type {RuleID, RuleModule, RuleReport} from '../testaro/registry';
import type {Act, BrowserID, Outcome, Report, StandardInstance, UncertaintyCode} from '../types';

// TYPES

// Metadata of one rule.
interface RuleMeta {
  id: RuleID;
  what: string;
  contaminates: boolean;
  needsAccessibleName: boolean;
  // Default outcome of the rule's violations ('failed' unless specified): 'cantTell' for a
  // heuristic rule whose violations need human confirmation; a violation may override it.
  outcome?: Outcome;
  // Default uncertainty code of the rule's cantTell violations.
  uncertainty?: UncertaintyCode;
  // Whether the rule's verdict on an element depends only on that element's subtree and
  // what it references, so a changed-scope test act may restrict the rule to changed subtrees.
  // Page-level rules (heading order, landmarks, duplicate IDs, focus order, hover, motion, …)
  // are not local: any change can alter their verdicts, so they always test the whole page.
  local: boolean;
  // Whether the rule runs concurrently with the serial rules instead of in their sequence. A concurrent rule launches and closes its own page, so its reporter receives no page; its arguments are (undefined, report, actIndex, withItems, signal, ...act args), where signal is an AbortSignal that aborts if the rule times out, so the rule can close its page. A concurrent rule must not be local, because the scope roots of local rules change during the serial sequence.
  concurrent?: boolean;
  timeOut: number;
  defaultOn: boolean;
  // Read below but defined by no rule, so the temporary-directory branch never runs;
  // verbatim from the original.
  needsTmpDir?: boolean;
}
// The properties of a test act that select its rules (see selectRules).
export interface RuleSpec {
  // The rules to test for, replacing the default rules.
  rules?: string[];
  // Rules to test for in addition to the default rules, and default rules not to test for.
  rulesForcedOn?: string[];
  rulesForcedOff?: string[];
}
// The testaro-act properties this reporter consumes.
interface TestaroAct extends Act, RuleSpec {
  args?: Record<string, unknown[]>;
  stopOnFail?: boolean;
  withItems?: boolean;
  // A target and browser type replacing those of the job, as in actSpecs.js.
  launch?: {target?: {url: string; what?: string}; browserID?: BrowserID};
  scope?: 'page' | 'changed';
  // Launch retries per rule (default TESTARO_RULE_RETRIES, else 2).
  retries?: number;
}
// The result of one rule test.
interface RuleTestResult {
  id: RuleID;
  prevented: boolean;
  error: string;
  data: unknown;
  totals: number[];
  instances: StandardInstance[];
  elapsedTime: number;
}
// A rule, its test result, and its report if the test ended without a timeout or an error.
interface RuleTest {
  rule: RuleMeta;
  ruleResult: RuleTestResult;
  ruleReport: RuleReport | null;
}
// A rule reporter as testRule calls it, with arguments it composes at run time.
type RuleCall = (...args: unknown[]) => ReturnType<RuleModule['reporter']>;

// CONSTANTS

// Metadata of all rules in default execution order.
const allRules: RuleMeta[] = [
  {
    id: 'adbID',
    what: 'elements with ambiguous or missing referenced descriptions',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'allCapStyle',
    what: 'elements with all-capital text transformation styles',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: false
  },
  {
    id: 'allCaps',
    what: 'elements with unnecessarily all-capital text substrings',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    outcome: 'cantTell',
    uncertainty: 'judgement-required',
    timeOut: 30,
    defaultOn: true
  },
  {
    id: 'allHidden',
    what: 'page that is entirely or mostly hidden',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'allSlanted',
    what: 'leaf elements with entirely italic or oblique text longer than 39 characters',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'altScheme',
    what: 'img elements with alt attributes having URLs as their entire values',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'attVal',
    what: 'elements with attributes having illicit values',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: false
  },
  {
    id: 'bulk',
    what: 'large count of visible elements',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'buttonStyles',
    what: 'buttons with style-property values that are not the most common among buttons',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: false
  },
  {
    id: 'captionLoc',
    what: 'caption elements that are not first children of table elements',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'datalistRef',
    what: 'elements with ambiguous or missing referenced datalist elements',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'distortion',
    what: 'distorted text',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'docType',
    what: 'document without a doctype property',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'embAc',
    what: 'active elements embedded in links or buttons',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'headEl',
    what: 'invalid elements within the head',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'headingAmb',
    what: 'same-level sibling headings with identical texts',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'headingStyles',
    what: 'headings with style-property values that are not the most common among headings of their levels',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: false
  },
  {
    id: 'hr',
    what: 'hr element instead of styles used for vertical segmentation',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'imageLink',
    what: 'links with image files as their destinations',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'labClash',
    what: 'labeling inconsistencies',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'legendLoc',
    what: 'legend elements that are not first children of fieldset elements',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'lineHeight',
    what: 'text with a line height less than 1.5 times its font size',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'linkExt',
    what: 'links that automatically open new windows',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'linkOldAtt',
    what: 'links with deprecated attributes',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'linkTo',
    what: 'links without destinations',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'linkStyles',
    what: 'links with style-property values that are not the most common among links of their kinds in their regions',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: false
  },
  {
    id: 'linkUl',
    what: 'missing underlines on inline links',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'miniText',
    what: 'text smaller than 11 pixels',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'nonTable',
    what: 'table elements used for layout',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'optRoleSel',
    what: 'Non-option elements with option roles that have no aria-selected attributes',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'pseudoP',
    what: 'adjacent br elements suspected of nonsemantically simulating p elements',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'radioSet',
    what: 'radio buttons not grouped into standard field sets',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'role',
    what: 'native-replacing explicit roles',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 20,
    defaultOn: true
  },
  {
    id: 'secHeading',
    what: 'headings that violate the logical level order in their sectioning containers',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'styleDiff',
    what: 'style inconsistencies (to be superseded by future revisions of buttonStyles, headingStyles, and linkStyles)',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'targetsNear',
    what: 'labels, buttons, inputs, and links too near each other',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'textSem',
    what: 'semantically vague elements i, b, and/or small',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'title',
    what: 'page title',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: false
  },
  {
    id: 'titledEl',
    what: 'title attributes on inappropriate elements',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'zIndex',
    what: 'non-default Z indexes',
    contaminates: false,
    needsAccessibleName: false,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'motion',
    what: 'motion without user request',
    concurrent: true,
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    // The budget covers its own launch, the grace period, two intervals, three tall-viewport images, and two comparisons. It runs concurrently with the serial rules, so a generous budget does not lengthen the act.
    timeOut: 60,
    // Off by default, because it costs a second visit per act and can mistake late loading for motion; a deployment may schedule it less often than its ordinary scans.
    defaultOn: false
  },
  {
    id: 'dupAtt',
    what: 'duplicate attribute values',
    contaminates: false,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'autocomplete',
    what: 'name and email inputs without autocomplete attributes',
    contaminates: false,
    needsAccessibleName: true,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'linkAmb',
    what: 'links with identical accessible names but different destinations',
    contaminates: false,
    needsAccessibleName: true,
    local: false,
    timeOut: 20,
    defaultOn: true
  },
  {
    id: 'phOnly',
    what: 'input elements with placeholders but no accessible names',
    contaminates: false,
    needsAccessibleName: true,
    local: true,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'buttonMenu',
    what: 'nonstandard keyboard navigation between items of button-controlled menus',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 15,
    defaultOn: true
  },
  {
    id: 'elements',
    what: 'data on specified elements',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: false
  },
  {
    id: 'focAll',
    what: 'discrepancies between focusable and Tab-focused elements',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: true
  },
  {
    id: 'focAndOp',
    what: 'Tab-focusable elements that are not operable or vice versa',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 5,
    defaultOn: true
  },
  {
    id: 'focInd',
    what: 'missing and nonstandard focus indicators',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: true
  },
  {
    id: 'focVis',
    what: 'links that are not entirely visible when focused',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: true
  },
  {
    id: 'hover',
    what: 'hover-caused content changes',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 20,
    defaultOn: true
  },
  {
    id: 'hovInd',
    what: 'hover indication nonstandard',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: true
  },
  {
    id: 'tabNav',
    what: 'nonstandard keyboard navigation between elements with the tab role',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: true
  },
  {
    id: 'textNodes',
    what: 'data on specified text nodes',
    contaminates: true,
    needsAccessibleName: false,
    local: false,
    timeOut: 10,
    defaultOn: false
  }
];

// ERROR HANDLER
process.on('unhandledRejection', reason => {
  console.error(`ERROR: Unhandled Promise Rejection (${reason})`);
});

// FUNCTIONS

// Tests a rule within its time limit and returns the rule, its test result, and its report. The limit is extended by any extra milliseconds.
const testRule = async (
  rule: RuleMeta, ruleArgs: unknown[], onTimeout?: () => void, extraMs = 0
): Promise<RuleTest> => {
  // Initialize the rule result.
  const ruleResult: RuleTestResult = {
    id: rule.id,
    prevented: false,
    error: '',
    data: {},
    totals: [0, 0, 0, 0],
    instances: [],
    elapsedTime: 0
  };
  let ruleReport: RuleReport | null = null;
  const startTime = Date.now();
  let timeout: NodeJS.Timeout | undefined;
  try {
    // Apply a time limit to the test.
    const timeLimit = applyMultiplier(1000 * rule.timeOut) + extraMs;
    // If the time limit expires during the test:
    const timer = new Promise<{timedOut: true}>(resolve => {
      timeout = setTimeout(() => {
        // Add data about the timeout to the rule result.
        ruleResult.prevented = true;
        ruleResult.error = 'Timeout';
        console.log(`ERROR: Test of testaro rule ${rule.id} timed out`);
        onTimeout?.();
        resolve({timedOut: true});
      }, timeLimit);
    });
    // Try to perform the test and get a test report, loading the rule via the registry.
    // The arguments are composed at run time (page, report, act index, withItems, then the act's args for the rule), so no type can check them against the reporter's parameters, which differ by rule.
    const testReport = (ruleModules[rule.id]().reporter as RuleCall)(... ruleArgs);
    // Get a test or timeout report.
    const raceReport: RuleReport | {timedOut: true} = await Promise.race([timer, testReport]);
    // If it was a test report:
    if (! ('timedOut' in raceReport)) {
      ruleReport = raceReport;
    }
    // If an abortable rule timed out, wait for it to finish cleaning up its resources.
    else if (onTimeout) {
      await testReport.catch(() => {});
    }
  }
  // If an error is thrown by the test:
  catch(error) {
    ruleResult.prevented = true;
    const isPageClosed = ['closed', 'Protocol error', 'Target page'].some(phrase =>
      (error as Error).message.includes(phrase)
    );
    // If the page has closed:
    if (isPageClosed) {
      // Report this.
      console.log(`ERROR: Test ${rule.id} failed because page closed`);
    }
    // Otherwise, i.e. if the page is open:
    else {
      // Add this to the rule result.
      ruleResult.error = (error as Error).message;
      console.log(`ERROR: Test of testaro rule ${rule.id} prevented (${(error as Error).message})`);
    }
  }
  finally {
    // Stop the timer, so it cannot report a timeout after the test has ended with an error.
    clearTimeout(timeout);
    // Add the elapsed time to the rule result.
    ruleResult.elapsedTime = Math.round((Date.now() - startTime) / 1000);
  }
  return {rule, ruleResult, ruleReport};
};

// The rules selected by a test act, or why the selection is invalid.
export interface RuleSelection {
  // IDs of the rules to be tested for, in allRules order (empty if the selection is invalid).
  ruleIDs: RuleID[];
  // Why the selection is invalid, or '' if it is valid.
  error: string;
  // Named rules that do not exist.
  unknownIDs: string[];
  // Notes about a valid selection, such as a deprecated form or an ignored unknown rule.
  warnings: string[];
}
/*
  Returns the rules that a testaro test act selects.
  - With neither rules nor rulesForcedOn nor rulesForcedOff: the default rules.
  - With rules: exactly the listed rules.
  - With rulesForcedOn and/or rulesForcedOff: the default rules, plus those forced on, minus those forced off.
  The selection is invalid if rules is combined with either forced property, if a rule is forced both on and off, if rules is empty, or if rules or rulesForcedOn names an unknown rule. An unknown rule in rulesForcedOff is ignored with a warning, because not testing for a rule that does not exist is harmless, while invalidating the selection would stop every rule of the act.
  For compatibility, rules may still begin with 'y' (only the listed rules) or 'n' (the default rules except the listed ones). That form is deprecated, and a warning says so.
  Rules are always tested for in allRules order, whatever the order in which they are named.
*/
export const selectRules = (act: RuleSpec): RuleSelection => {
  const {rules, rulesForcedOn, rulesForcedOff} = act;
  const allRuleIDs: string[] = allRules.map(rule => rule.id);
  const defaultIDs: string[] = allRules.filter(rule => rule.defaultOn).map(rule => rule.id);
  const selection: RuleSelection = {ruleIDs: [], error: '', unknownIDs: [], warnings: []};
  const getUnknown = (ids: string[]) => ids.filter(id => ! allRuleIDs.includes(id));
  const invalidate = (error: string) => {
    selection.error = error;
    return selection;
  };
  const choose = (ids: Set<string>) => {
    selection.ruleIDs = allRules.filter(rule => ids.has(rule.id)).map(rule => rule.id);
    return selection;
  };
  // If an explicit list is combined with forced rules:
  if (rules && (rulesForcedOn || rulesForcedOff)) {
    return invalidate('rules cannot be combined with rulesForcedOn or rulesForcedOff');
  }
  // Otherwise, if there is an explicit list:
  if (rules) {
    const legacyMode = ['y', 'n'].includes(rules[0]) ? rules[0] : '';
    const listedIDs = legacyMode ? rules.slice(1) : rules;
    if (! listedIDs.length) {
      return invalidate('rules names no rules');
    }
    selection.unknownIDs = getUnknown(listedIDs);
    if (selection.unknownIDs.length) {
      return invalidate(`unknown rules: ${selection.unknownIDs.join(', ')}`);
    }
    if (legacyMode) {
      selection.warnings.push(
        legacyMode === 'y'
          ? 'The leading \'y\' of rules is deprecated: list only the rule IDs'
          : 'The leading \'n\' of rules is deprecated: use rulesForcedOff instead'
      );
    }
    return choose(new Set(
      legacyMode === 'n' ? defaultIDs.filter(id => ! listedIDs.includes(id)) : listedIDs
    ));
  }
  // Otherwise, start from the default rules and apply any forced rules.
  const onIDs = rulesForcedOn ?? [];
  const offIDs = rulesForcedOff ?? [];
  const conflictIDs = onIDs.filter(id => offIDs.includes(id));
  if (conflictIDs.length) {
    return invalidate(`rules forced both on and off: ${conflictIDs.join(', ')}`);
  }
  const unknownOnIDs = getUnknown(onIDs);
  const unknownOffIDs = getUnknown(offIDs);
  selection.unknownIDs = [...unknownOnIDs, ...unknownOffIDs];
  if (unknownOnIDs.length) {
    return invalidate(`unknown rules: ${unknownOnIDs.join(', ')}`);
  }
  if (unknownOffIDs.length) {
    selection.warnings.push(
      `Unknown rules in rulesForcedOff were ignored: ${unknownOffIDs.join(', ')}`
    );
  }
  return choose(new Set([...defaultIDs, ...onIDs].filter(id => ! offIDs.includes(id))));
};

// Conducts and reports Testaro tests.
// The page is null after a failed relaunch (launch returns null), as before the typing of launch.
export const reporter = async (page: Page | null | undefined, report: Report, actIndex: number) => {
  const act = report.acts[actIndex] as TestaroAct;
  const givenPage = page;
  const {args, stopOnFail, withItems} = act;
  // Get the target of the act's launch property (see actSpecs.js), if any, else that of the job.
  const target = (act.launch?.target || report.target)!;
  const url = target.url;
  const browserID = act.launch ? act.launch.browserID || report.browserID : report.browserID;
  const argRules = args ? Object.keys(args) : null;
  // Get the rules to be tested for.
  const selection = selectRules(act);
  selection.warnings.forEach(warning => console.log(`WARNING: ${warning}`));
  // Initialize the act data.
  const data: {
    prevented: boolean;
    error: string;
    rulePreventions: Record<string, string>;
    rulesInvalid: string[];
    ruleWarnings?: string[];
    ruleTestTimes: [string, number][];
    ruleData: Record<string, unknown>;
    scope?: {localRules: string[]; pageRules: string[]};
  } = {
    prevented: false,
    error: '',
    rulePreventions: {},
    rulesInvalid: selection.unknownIDs,
    ruleTestTimes: [],
    ruleData: {}
  };
  if (selection.warnings.length) {
    data.ruleWarnings = selection.warnings;
  }
  // The changed subtree roots the act is scoped to, if any (report.scope, set by the acts loop).
  const scopeRoots = report.scope?.roots ?? null;
  if (scopeRoots) {
    data.scope = {localRules: [], pageRules: []};
  }
  // Initialize the act result.
  const result: {
    nativeResult: Record<string, unknown>;
    standardResult: {
      prevented: boolean;
      totals: number[];
      outcomeTotals: Record<Outcome, number>;
      instances: StandardInstance[];
    };
  } = {
    nativeResult: {},
    standardResult: getStandardResult() as {
      prevented: boolean;
      totals: number[];
      outcomeTotals: Record<Outcome, number>;
      instances: StandardInstance[];
    }
  };
  const {standardResult} = result;
  // Adds a rule test to the act data and the standard result.
  const recordRuleTest = ({rule, ruleResult, ruleReport}: RuleTest) => {
    // If the test ended with a report:
    if (ruleReport) {
      // Add the rule-report properties to the rule result.
      ruleResult.data = ruleReport.data;
      ruleResult.totals = ruleReport.totals;
      ruleResult.instances = ruleReport.standardInstances as StandardInstance[];
      // Add the rule-result properties to the result.
      if (Object.keys(ruleReport.data as Record<string, unknown>).length) {
        data.ruleData[rule.id] = ruleResult.data;
      }
      if (ruleResult.totals) {
        ruleResult.totals.forEach((total, index) => {
          standardResult.totals[index] += Math.round(total);
        });
      }
      if (ruleResult.instances?.length) {
        // Apply the rule's default outcome to instances without their own.
        ruleResult.instances.forEach(instance => {
          instance.outcome ??= rule.outcome ?? 'failed';
          if (instance.outcome === 'cantTell' && rule.uncertainty) {
            instance.uncertainty ??= rule.uncertainty;
          }
          standardResult.outcomeTotals[instance.outcome] += instance.count || 1;
        });
        standardResult.instances.push(... ruleResult.instances);
      }
    }
    // Add the elapsed time to the data.
    data.ruleTestTimes.push([rule.id, ruleResult.elapsedTime]);
    // If the test timed out or otherwise failed:
    if (ruleResult.prevented) {
      // Add this and the error to the data.
      data.rulePreventions[rule.id] = ruleResult.error;
    }
  };
  // If the rule selection is valid:
  if (! selection.error) {
    // Get the rules to be tested for, in their execution order.
    const jobRules = allRules.filter(rule => selection.ruleIDs.includes(rule.id));
    // Separate the rules that run concurrently on their own pages from the serial rules.
    const concurrentRules = jobRules.filter(rule => rule.concurrent);
    const serialRules = jobRules.filter(rule => ! rule.concurrent);
    // Start the tests of the concurrent rules without waiting for them to end.
    const concurrentTests = concurrentRules.map(rule => {
      console.log(`Starting concurrent rule ${rule.id}`);
      // A concurrent rule tests the whole page, whatever the scope.
      if (scopeRoots) {
        data.scope!.pageRules.push(rule.id);
      }
      // Create a signal with which to tell the rule that it has timed out.
      const aborter = new AbortController();
      // Initialize an argument array for the reporter, with no page.
      const ruleArgs: unknown[] = [undefined, report, actIndex, withItems, aborter.signal];
      // If the testaro test act specifies extra arguments for this rule:
      if (argRules?.includes(rule.id)) {
        // Add them to the argument array.
        ruleArgs.push(... args![rule.id]);
      }
      // The rule visits the page itself, so its time limit must cover the waits of a replay.
      return testRule(
        rule, ruleArgs, () => aborter.abort(), getReplayWaitMs(report, report.activeCheckpoint)
      );
    });
    // Initialize the tests of the serial rules.
    const ruleTests: RuleTest[] = [];
    let justPrevented = false;
    // For each serial rule to be tested for:
    for (let ruleIndex = 0; ruleIndex < serialRules.length; ruleIndex++) {
      const rule = serialRules[ruleIndex];
      console.log(`Starting rule ${rule.id}`);
      // Make the browser emulate headedness in all cases, because performance does not suffer.
      const headEmulation = rule.id.startsWith('shoot') ? 'high' : 'high';
      // Get whether the rule needs a new browser launched. Under page isolation the first rules
      // run on the live page provided; a contaminating rule still gets a fresh page.
      const previousRule = ruleIndex > 0 ? serialRules[ruleIndex - 1] : null;
      const needsLaunch = (ruleIndex === 0 && ! (page && report.jobData?.isolation === 'page'))
      || justPrevented
      || Boolean(previousRule?.contaminates)
      || serialRules[ruleIndex].needsAccessibleName && ! previousRule?.needsAccessibleName
      && ! (ruleIndex === 0 && page);
      const pageClosed = page && page.isClosed();
      // If it does, or if the page has closed:
      if (needsLaunch || pageClosed) {
        // If the page has closed when it is expected to be open:
        if (pageClosed && ! needsLaunch) {
          // Report this.
          console.log(`WARNING: Relaunching browser for test ${rule.id} after abnormal closure`);
        }
        // Create a browser, replace the page, and visit the target, retrying twice if necessary.
        page = await launch({
          report,
          actIndex,
          tempBrowserID: browserID,
          tempURL: url,
          headEmulation,
          xPathNeed: 'script',
          needsAccessibleName: serialRules[ruleIndex].needsAccessibleName,
          retries: Number.isInteger(act.retries) && (act.retries as number) >= 0
            ? act.retries as number
            : ruleLaunchRetries
        });
      }
      // Otherwise, if the first serial rule runs on the given live page, which no launch for this act prepared:
      else if (ruleIndex === 0 && givenPage) {
        // Give it the XPath script that doTest uses and, if the rule needs them, accessible names.
        await preparePage(page!, {xPathNeed: 'script', needsAccessibleName: rule.needsAccessibleName});
      }
      // If no page exists, the launch (or the replay of a checkpoint's acts) failed: the
      // target is unreachable, so prevent the act and stop testing rules.
      if (! page) {
        // The launch recorded its reason on the act. Keep it: the data and result returned here replace the act's, so it would otherwise be lost. The rule is identified by its key in rulePreventions.
        const message = String(
          report.jobData?.abortMessage
          || act.data?.error
          || `Launch or checkpoint replay failed before rule ${rule.id}`
        );
        data.rulePreventions[rule.id] = message;
        data.prevented = true;
        data.error = message;
        standardResult.prevented = true;
        console.log(`ERROR: ${message}`);
        break;
      }
      // Report crashes and disconnections during this test.
      let crashHandler: (() => void) | null | undefined;
      let disconnectHandler: (() => void) | null | undefined;
      if (page && ! page.isClosed()) {
        crashHandler = () => {
          console.log(`ERROR: Page crashed during ${rule.id} test`);
        };
        page.on('crash', crashHandler);
      }
      // The page exists whenever this runs; verbatim from the original.
      const browser = page!.context().browser();
      if (browser) {
        disconnectHandler = () => {
          console.log(`ERROR: Browser disconnected during ${rule.id} test`);
        };
        browser.on('disconnected', disconnectHandler);
      }
      // Restrict an element-local rule to the scope roots; a page-level rule tests the page.
      if (scopeRoots) {
        report.ruleScopeRoots = rule.local ? scopeRoots : null;
        (rule.local ? data.scope!.localRules : data.scope!.pageRules).push(rule.id);
      }
      // Initialize an argument array for the reporter.
      const ruleArgs: unknown[] = [page, report, actIndex, withItems];
      // If the rule needs a temporary directory:
      if (rule.needsTmpDir) {
        // Add its path to the argument array.
        ruleArgs.push(report.jobData!.tmpDir);
      }
      // If the testaro test act specifies extra arguments for this rule:
      if (argRules?.includes(rule.id)) {
        // Add them to the argument array.
        ruleArgs.push(... args![rule.id]);
      }
      // Test the rule and keep the test for recording after all tests have ended.
      const ruleTest = await testRule(rule, ruleArgs);
      ruleTests.push(ruleTest);
      justPrevented = ruleTest.ruleResult.prevented;
      // Clear the error listeners.
      if (page && ! page.isClosed() && crashHandler) {
        page.off('crash', crashHandler);
        crashHandler = null;
      }
      if (browser && disconnectHandler) {
        browser.off('disconnected', disconnectHandler);
        disconnectHandler = null;
      }
      // Force a garbage collection.
      try {
        if (global.gc) {
          global.gc();
        }
      }
      catch(error) {}
      // If testing is to stop after a failure and the page failed the test:
      if (stopOnFail && ruleTest.ruleReport?.totals?.some(total => total)) {
        // Test for no more serial rules.
        break;
      }
    }
    // Wait for the tests of the concurrent rules to end and add them to the tests.
    ruleTests.push(... await Promise.all(concurrentTests));
    if (ruleTests.length && ruleTests.every(test => test.ruleResult.prevented)) {
      data.prevented = true;
      standardResult.prevented = true;
      data.error ||= 'All attempted Testaro rules were prevented';
    }
    // Record the tests in the order of the rules.
    ruleTests
    .sort((a, b) => jobRules.indexOf(a.rule) - jobRules.indexOf(b.rule))
    .forEach(recordRuleTest);
    // Sort the rule test times.
    data.ruleTestTimes.sort((a, b) => b[1] - a[1]);
  }
  // Otherwise, i.e. if the rule selection is invalid:
  else {
    // Report this and stop testing.
    standardResult.prevented = true;
    data.prevented = true;
    const message = `ERROR: Testaro rule specification invalid (${selection.error})`;
    data.error = message;
    console.log(message);
  }
  // Close the last page the tool launched, unless it is the live page it was given.
  if (page && page !== givenPage) {
    await browserClose(page);
  }
  delete report.ruleScopeRoots;
  return {
    data,
    result
  };
};
