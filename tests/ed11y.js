"use strict";
/*
  © 2023–2024 CVS Health and/or one of its affiliates. All rights reserved.
  © 2026 Jeff Witt.
  © 2025–2026 Jonathan Robert Pool.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.reporter = void 0;
// IMPORTS
const fs = __importStar(require("fs/promises"));
const xPath_1 = require("../procs/xPath");
const standard_1 = require("../procs/standard");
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
const getToolCode = (script) => `window.getEd11yTool = () => {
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
const reporter = async (page, report, actIndex) => {
    const act = report.acts[actIndex];
    // Initialize the act report.
    let data = {};
    const result = {
        nativeResult: {},
        standardResult: {}
    };
    const standard = report.standard !== 'no';
    // If standard results are to be reported:
    if (standard) {
        // Initialize the standard result.
        result.standardResult = (0, standard_1.getStandardResult)();
    }
    // Get the tool script.
    const script = await fs.readFile(`${__dirname}/../ed11y/editoria11y.min.js`, 'utf8');
    try {
        // Make copies of the tool available in the page. A script element would be refused by a page whose content security policy forbids inline scripts, so the code is instead evaluated in the page, which no such policy prevents.
        await page.evaluate(getToolCode(script));
    }
    // If the tool script failed to run:
    catch (error) {
        // Report the prevention.
        data.prevented = true;
        data.error = `Editoria11y script failed to run (${error.message.slice(0, 200)})`;
        if (standard) {
            result.standardResult.prevented = true;
        }
        return {
            data,
            result
        };
    }
    // Perform the specified tests and populate the native result.
    result.nativeResult = await page.evaluate(args => new Promise(resolve => {
        const { rulesToTest, failureCheckInterval } = args;
        const { tool, toolErrors, errorTagName } = getEd11yTool();
        let failureChecker;
        // Returns a text with its whitespace compacted.
        const compact = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
        // Stops waiting, removes any elements that report errors of the tool, and returns a native result.
        const finish = (nativeResult) => {
            clearInterval(failureChecker);
            document.removeEventListener('ed11yResults', reportResults);
            document.querySelectorAll(errorTagName).forEach(element => element.remove());
            resolve(nativeResult);
        };
        // Returns the native result when a copy of Editoria11y announces results.
        const reportResults = (event) => {
            const { results } = event.detail;
            // If they are those of another copy, such as one that the page itself uses:
            if (results !== tool.State.results) {
                // Disregard them.
                return;
            }
            // If rules were selected, disregard results of other rules.
            const testResults = results.filter(result => !rulesToTest || rulesToTest.includes(result.test));
            const errorCount = testResults.filter(result => result.type === 'error').length;
            finish({
                resultCount: testResults.length,
                errorCount,
                warningCount: testResults.length - errorCount,
                results: testResults.map(result => {
                    const element = result.element ?? document.documentElement;
                    // The content is an element that contains a title and advice.
                    const { content } = result;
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
                ...(toolErrors.length ? { toolErrors } : {})
            });
        };
        document.addEventListener('ed11yResults', reportResults);
        // Before announcing results, Editoria11y replaces the dismissal key of each with a hash of it, made with crypto.subtle, which exists only in secure contexts. On an http page it therefore failed and never announced results. It makes no hash of a key that it has already hashed, so make every key appear to be its own hash. Testaro does not use the keys.
        tool.UI.dismissKeys = new Proxy({}, {
            get: (_, key) => key
        });
        // Editoria11y does not announce a failure of a run, so check for one periodically.
        failureChecker = setInterval(() => {
            if (toolErrors.length && !tool.UI.running) {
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
        catch (error) {
            finish({
                prevented: true,
                error: error.message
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
        data.error = result.nativeResult.error;
        if (standard) {
            result.standardResult.prevented = true;
        }
    }
    // Otherwise, i.e. if it ran, and if a standard result is to be reported:
    else if (standard) {
        const { standardResult } = result;
        const { warningCount, errorCount, results } = result.nativeResult;
        // Populate the standard-result totals.
        standardResult.totals = [warningCount, 0, errorCount, 0];
        // For each native-result instance:
        results.forEach(nativeInstance => {
            // Create a standard-result instance.
            const { test, type, title, xPath } = nativeInstance;
            const isError = type === 'error';
            // A warning is a manual check.
            (0, standard_1.pushInstance)(standardResult, {
                ruleID: test,
                what: title,
                ordinalSeverity: isError ? 2 : 0,
                outcome: isError ? 'failed' : 'cantTell',
                uncertainty: isError ? undefined : 'judgement-required',
                catalogIndex: (0, xPath_1.getXPathCatalogIndex)(report, xPath)
            });
        });
    }
    return {
        data,
        result
    };
};
exports.reporter = reporter;
