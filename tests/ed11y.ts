/*
  © 2023–2024 CVS Health and/or one of its affiliates. All rights reserved.
  © 2026 Jeff Witt.
  © 2025–2026 Jonathan Robert Pool.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

// IMPORTS

import * as fs from 'fs/promises';
import type {Page} from 'playwright';
import {getXPathCatalogIndex} from '../procs/xPath';
import {getStandardResult, pushInstance} from '../procs/standard';
import type {Act, Report, SeverityTotals, StandardInstance, StandardResult} from '../types';

// TYPES

// The ed11y-act properties this reporter consumes.
interface Ed11yAct extends Act {
  rules?: string[];
}
// One test result of Editoria11y.
interface Ed11yToolResult {
  test: string;
  type: 'error' | 'warning';
  content: Element | string;
  element: Element | null;
}
// One instance of the native result.
interface Ed11yNativeInstance {
  test: string;
  type: 'error' | 'warning';
  title: string;
  content: string;
  html: string;
  xPath: string | null | undefined;
}
// The native result: totals and instances, or a prevention report.
interface Ed11yNativeResult {
  resultCount?: number;
  errorCount?: number;
  warningCount?: number;
  results?: Ed11yNativeInstance[];
  // Errors thrown by groups of tests, whose results are therefore missing.
  toolErrors?: string[];
  prevented?: boolean;
  error?: string;
}

/*
  A copy of Editoria11y made in the page by window.getEd11yTool: the exports of its script that the reporter uses, the messages of the errors that it has caught, and the name of the element that it adds to the page for each such error. Declared without a value, so this declaration is erased at emit and the reference inside the page.evaluate callback remains a bare page-global reference.
*/
declare const getEd11yTool: () => {
  tool: {
    Ed11y: new (options: {
      alertMode: string;
      autoDetectShadowComponents: boolean;
      cssUrls: string[];
      watchForChanges: boolean;
    }) => unknown;
    State: {results: Ed11yToolResult[]};
    UI: {running: boolean; dismissKeys: Record<string, string>};
  };
  toolErrors: string[];
  errorTagName: string;
};

/*
  ed11y
  Implements the Editoria11y ruleset for accessibility.
  Compiled to ed11y.js by tsc (issue #73); edit this file, not the emitted one.
*/

// CONSTANTS

// How often, in milliseconds, to check whether Editoria11y has failed without announcing results.
const failureCheckInterval = 200;

// FUNCTIONS

/*
  Returns code that gives a page a function, getEd11yTool, returning a new copy of Editoria11y. The script runs in the scope of that function, with its own versions of 5 names that it would otherwise look up in the page:
  - module, exports, define: The script exports to module.exports, as if loaded by Node, instead of creating an Ed11y global. Thus it neither replaces an Ed11y global of a page that itself uses Editoria11y nor registers itself with a module loader of the page.
  - customElements: Each copy registers its custom elements under names of its own, because a document permits only one registration per name. Editoria11y can be run only once per copy, so a page that is tested again, as it can be under page isolation, needs a new copy.
  - console: Editoria11y catches its errors and logs them, so the log is where they can be collected.
*/
const getToolCode = (script: string) => `window.getEd11yTool = () => {
  const module = {exports: {}};
  const {exports} = module;
  const define = undefined;
  window.ed11yToolCount = (window.ed11yToolCount ?? 0) + 1;
  const suffix = '-testaro-' + window.ed11yToolCount;
  const customElements = {
    define: (name, elementClass) => window.customElements.define(name + suffix, elementClass)
  };
  const toolErrors = [];
  const console = {
    ...window.console,
    error: (...args) => {
      const error = args.find(arg => arg instanceof Error);
      if (error) {
        toolErrors.push(error.message);
      }
    }
  };
  ${script}
  ;return {tool: module.exports, toolErrors, errorTagName: 'sa11y-console-error' + suffix};
};
void 0;`;
// Performs and reports the Editoria11y tests.
export const reporter = async (page: Page, report: Report, actIndex: number) => {
  const act = report.acts[actIndex] as Ed11yAct;
  // Initialize the act report.
  let data: {prevented?: boolean; error?: string} = {};
  const result: {nativeResult: Ed11yNativeResult; standardResult: StandardResult} = {
    nativeResult: {},
    standardResult: {}
  };
  const standard = report.standard !== 'no';
  // If standard results are to be reported:
  if (standard) {
    // Initialize the standard result.
    result.standardResult = getStandardResult();
  }
  // Get the tool script.
  const script = await fs.readFile(`${__dirname}/../ed11y/editoria11y.min.js`, 'utf8');
  try {
    // Make copies of the tool available in the page. A script element would be refused by a page whose content security policy forbids inline scripts, so the code is instead evaluated in the page, which no such policy prevents.
    await page.evaluate(getToolCode(script));
  }
  // If the tool script failed to run:
  catch(error) {
    // Report the prevention.
    data.prevented = true;
    data.error = `Editoria11y script failed to run (${(error as Error).message.slice(0, 200)})`;
    if (standard) {
      result.standardResult.prevented = true;
    }
    return {
      data,
      result
    };
  }
  // Perform the specified tests and populate the native result.
  result.nativeResult = await page.evaluate(args => new Promise<Ed11yNativeResult>(resolve => {
    const {rulesToTest, failureCheckInterval} = args;
    const {tool, toolErrors, errorTagName} = getEd11yTool();
    let failureChecker: ReturnType<typeof setInterval>;
    // Returns a text with its whitespace compacted.
    const compact = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
    // Stops waiting, removes any elements that report errors of the tool, and returns a native result.
    const finish = (nativeResult: Ed11yNativeResult) => {
      clearInterval(failureChecker);
      document.removeEventListener('ed11yResults', reportResults);
      document.querySelectorAll(errorTagName).forEach(element => element.remove());
      resolve(nativeResult);
    };
    // Returns the native result when a copy of Editoria11y announces results.
    const reportResults = (event: Event) => {
      const {results} = (event as CustomEvent<{results: Ed11yToolResult[]}>).detail;
      // If they are those of another copy, such as one that the page itself uses:
      if (results !== tool.State.results) {
        // Disregard them.
        return;
      }
      // If rules were selected, disregard results of other rules.
      const testResults = results.filter(result => ! rulesToTest || rulesToTest.includes(result.test));
      const errorCount = testResults.filter(result => result.type === 'error').length;
      finish({
        resultCount: testResults.length,
        errorCount,
        warningCount: testResults.length - errorCount,
        results: testResults.map(result => {
          const element = result.element ?? document.documentElement;
          // The content is an element that contains a title and advice.
          const {content} = result;
          const isMarkup = content instanceof Element;
          const contentText = compact(isMarkup ? content.textContent : content);
          return {
            test: result.test,
            type: result.type,
            title: compact(isMarkup ? content.querySelector('.title')?.textContent : '')
              || contentText
              || result.test,
            content: contentText,
            html: element.outerHTML.slice(0, 500),
            xPath: window.getXPath(element)
          };
        }),
        ... (toolErrors.length ? {toolErrors} : {})
      });
    };
    document.addEventListener('ed11yResults', reportResults);
    // Before announcing results, Editoria11y replaces the dismissal key of each with a hash of it, made with crypto.subtle, which exists only in secure contexts. On an http page it therefore failed and never announced results. It makes no hash of a key that it has already hashed, so make every key appear to be its own hash. Testaro does not use the keys.
    tool.UI.dismissKeys = new Proxy({}, {
      get: (_, key) => key
    });
    // Editoria11y does not announce a failure of a run, so check for one periodically.
    failureChecker = setInterval(() => {
      if (toolErrors.length && ! tool.UI.running) {
        finish({
          prevented: true,
          error: toolErrors.join('; ')
        });
      }
    }, failureCheckInterval);
    // Run Editoria11y, without its user interface, style sheet (which it would otherwise get from a content-delivery network), and observation of changes to the page.
    try {
      new tool.Ed11y({
        alertMode: 'headless',
        autoDetectShadowComponents: true,
        cssUrls: [],
        watchForChanges: false
      });
    }
    catch(error) {
      finish({
        prevented: true,
        error: (error as Error).message
      });
    }
  }), {
    rulesToTest: act.rules,
    failureCheckInterval
  });
  // If the tool script failed to run:
  if (result.nativeResult.prevented) {
    // Report the prevention.
    data.prevented = true;
    data.error = result.nativeResult.error as string;
    if (standard) {
      result.standardResult.prevented = true;
    }
  }
  // Otherwise, i.e. if it ran, and if a standard result is to be reported:
  else if (standard) {
    const {standardResult} = result;
    const {warningCount, errorCount, results} = result.nativeResult as Required<Ed11yNativeResult>;
    // Populate the standard-result totals.
    standardResult.totals = [warningCount, 0, errorCount, 0] as SeverityTotals;
    // For each native-result instance:
    results.forEach(nativeInstance => {
      // Create a standard-result instance.
      const {test, type, title, xPath} = nativeInstance;
      const isError = type === 'error';
      // A warning is a manual check.
      pushInstance(standardResult, {
        ruleID: test,
        what: title,
        ordinalSeverity: isError ? 2 : 0,
        outcome: isError ? 'failed' : 'cantTell',
        uncertainty: isError ? undefined : 'judgement-required',
        catalogIndex: getXPathCatalogIndex(report, xPath as string)
      });
    });
  }
  return {
    data,
    result
  };
};
