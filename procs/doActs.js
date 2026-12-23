"use strict";
/*
  © 2021–2025 CVS Health and/or one of its affiliates. All rights reserved.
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
exports.doActs = exports.isTrue = void 0;
const error_1 = require("./error");
const launch_1 = require("./launch");
// Function to perform a test act in this process (browser and page isolation).
const testAct_1 = require("./testAct");
const job_1 = require("./job");
// Function to find the subtrees changed since the previous checkpoint.
const scope_1 = require("./scope");
// Function to build the running list of issues across checkpoints.
const flow_1 = require("./flow");
const child_process_1 = require("child_process");
const catalog_1 = require("./catalog");
// Function to perform an act on a live page.
const actDo_1 = require("./actDo");
// Function to snapshot a page state as a checkpoint.
const checkpoint_1 = require("./checkpoint");
// Function to get an empty standard result.
const standard_1 = require("./standard");
// Function to scale time limits.
const config_1 = require("./config");
// Function to get a compact timestamp.
const dateTime_1 = require("./dateTime");
// Modules to handle file system operations.
const fs = __importStar(require("fs/promises"));
const path = __importStar(require("path"));
// CONSTANTS
// Milliseconds to wait between actions.
const waits = Number.parseInt(process.env.WAITS) || 0;
// Time limits in seconds on rule engines, including the page reloads of the testaro rule engine when they succeed at once. Time that launches lose to failed attempts and the waits before retries extends a limit, up to launchRetryAllowance times it (#253).
const timeLimits = {
    alfa: 60,
    aslint: 45,
    axe: 30,
    ed11y: 30,
    htmlcs: 30,
    ibm: 30,
    nuVal: 40,
    nuVnu: 25,
    pour: 35,
    qualWeb: 45,
    surea11y: 35,
    testaro: 200 + Math.round(6 * waits / 1000),
    wave: 45
};
// Greatest numbers of visits that acts of tools make to their pages, if more than 1. Each contaminating or concurrent Testaro rule can require another visit, and each visit at a later checkpoint replays the acts of the checkpoint.
const visitCounts = {
    testaro: 15
};
// Abort aggressiveness.
const abortAssertively = process.env.ABORT_ASSERTIVELY === 'true';
// WAVE API credits that a request costs, by report type.
const waveCosts = { 1: 1, 2: 2, 3: 3, 4: 3 };
// VARIABLES
// The most recent WAVE credit balance that a wave act reported in this process, which outlives a job when a watcher performs several jobs, and the credits that timed-out wave acts have probably cost since then.
let lastWaveBalance = null;
// FUNCTIONS
// Returns a view of a standard instance that includes the legacy element properties (tagName,
// id, excerpt, location, boxID, pathID, text) derived from its catalog entry, so that
// expectations written before the catalog existed can still be evaluated. A summary instance
// (no catalog entry) gets the empty values that legacy summary instances carried.
const getLegacyInstanceView = (instance, catalog) => {
    const view = { ...instance };
    const entry = instance.catalogIndex === undefined ? null : catalog?.[String(instance.catalogIndex)];
    if (!entry) {
        view.tagName ??= '';
        view.id ??= '';
        view.excerpt ??= '';
        view.location ??= { doc: '', type: '', spec: {} };
        return view;
    }
    ['tagName', 'id', 'pathID', 'boxID', 'text', 'startTag'].forEach(key => {
        if (view[key] === undefined && entry[key] !== undefined) {
            view[key] = entry[key];
        }
    });
    // The legacy excerpt was the element text, or its markup if it had no text.
    if (view.excerpt === undefined) {
        view.excerpt = entry.text || entry.startTag || '';
    }
    if (view.location === undefined) {
        if (entry.id) {
            view.location = { doc: 'dom', type: 'selector', spec: `#${entry.id}` };
        }
        else if (entry.boxID) {
            const [x, y, width, height] = entry.boxID.split(/[:,]/).map(Number);
            view.location = { doc: 'dom', type: 'box', spec: { x, y, width, height } };
        }
        else if (entry.pathID) {
            view.location = { doc: 'dom', type: 'xpath', spec: entry.pathID };
        }
    }
    return view;
};
/*
  Returns a property value and whether it satisfies an expectation (undefined if the relation is
  not one of the relations). The object is an act, an act's result, or (in the validators) a
  report. The expectation comes from a job and is not validated, so its parts are read as they
  are.
*/
const isTrue = (object, specs, catalog) => {
    const property = specs[0];
    /*
      A property path that is not a nonempty string cannot be evaluated: it is unfulfilled. An
      empty path would make the actual value the object itself, so an act's expectation of it
      would put the act inside its own expectations, and the report could not be serialized
      (#228). A path that is not a string would make split throw.
    */
    if (typeof property !== 'string' || !property.length) {
        return [null, false];
    }
    const propertyTree = property.split('.');
    // Test-act expectations reference results by property path. Most fixtures use the
    // bare standardResult.* path, whose value lives at act.result.standardResult; a few
    // use result.* directly on the act. Resolve against act.result when the first segment
    // is absent on the act but present on act.result, so both conventions work.
    let base = object;
    if (property.length && object && object[propertyTree[0]] === undefined
        && object.result && object.result[propertyTree[0]] !== undefined) {
        base = object.result;
    }
    // An undefined object has no properties.
    let actual = base?.[propertyTree[0]];
    // Identify the actual value of the specified property.
    while (propertyTree.length > 1 && actual !== undefined) {
        propertyTree.shift();
        actual = actual[propertyTree[0]];
        // If the value is a standard instance, include its legacy element view.
        if (actual && typeof actual === 'object' && catalog
            && actual.ruleID !== undefined
            && actual.ordinalSeverity !== undefined) {
            actual = getLegacyInstanceView(actual, catalog);
        }
    }
    // If the expectation is that the property does not exist:
    if (specs.length === 1) {
        // Return whether the expectation is satisfied.
        return [actual, actual === undefined];
    }
    // Otherwise, i.e. if the expectation is of a property value:
    else if (specs.length === 3) {
        // Return whether the expectation was fulfilled.
        const relation = specs[1];
        const criterion = specs[2];
        let satisfied;
        if (actual === undefined) {
            return [null, false];
        }
        else if (relation === '=') {
            satisfied = actual === criterion;
        }
        // The operands are compared as JavaScript compares them, whatever their types.
        else if (relation === '<') {
            satisfied = actual < criterion;
        }
        else if (relation === '>') {
            satisfied = actual > criterion;
        }
        else if (relation === '!') {
            satisfied = actual !== criterion;
        }
        else if (relation === 'i') {
            satisfied = typeof actual === 'string' && actual.includes(criterion);
        }
        else if (relation === '!i') {
            satisfied = typeof actual === 'string' && !actual.includes(criterion);
        }
        else if (relation === 'e') {
            satisfied = typeof actual === 'object'
                && JSON.stringify(actual) === JSON.stringify(criterion);
        }
        return [actual, satisfied];
    }
    // Otherwise, i.e. if the specifications are invalid:
    else {
        // Return this.
        return [null, false];
    }
};
exports.isTrue = isTrue;
// Returns the browser ID of an act.
const getActBrowserID = (report, actIndex) => report?.acts[actIndex]?.browserID
    || report?.browserID
    || '';
// Returns the target URL of an act.
const getActTargetURL = (report, actIndex) => report?.acts[actIndex]?.target?.url
    || report?.target?.url
    || '';
// Performs the acts in a report and adds the results to the report.
const doActs = async (report, opts = {}) => {
    // Fire-and-forget progress emitter (see #44), mirroring run.js: a handler
    // exception is logged, never propagated, so a faulty consumer can never abort
    // the job.
    const emitProgress = (event) => {
        if (opts && typeof opts.onProgress === 'function') {
            try {
                opts.onProgress(event);
            }
            catch (error) {
                console.log(`ERROR in onProgress callback: ${error.message}`);
            }
        }
    };
    /*
      Signals the end of a test act and, if the act produced no results, logs why, so that a reader of the log learns of the failure of an act whose start was logged. After a wave act, also records the WAVE credit balance or, if the act timed out without reporting it, logs an estimate, since WAVE charges for a request even when the act stops waiting for its response.
    */
    const endTestAct = (actIndex, act, outcome, elapsedMs) => {
        const { type, which } = act;
        emitProgress({
            event: 'actEnd',
            index: actIndex,
            type,
            which,
            checkpoint: act.checkpoint,
            outcome,
            elapsedMs
        });
        if (outcome !== 'success') {
            const data = typeof act.data === 'object' && act.data ? act.data : {};
            const reason = typeof data.error === 'string' && data.error ? data.error : 'reason unknown';
            const ending = outcome === 'timedOut' ? 'timed out' : 'was prevented';
            console.log(`>>>> test ${which} ${ending}; no results (${reason})`);
        }
        if (which === 'wave') {
            const data = typeof act.data === 'object' && act.data ? act.data : {};
            const credits = data.creditsRemaining;
            // If the act reported the balance, record it.
            if (typeof credits === 'number') {
                lastWaveBalance = { credits, time: (0, dateTime_1.nowString)(), charged: 0, timeouts: 0 };
            }
            // Otherwise, if the act timed out, the request may have been charged for, so log an estimate.
            else if (outcome === 'timedOut') {
                const reportType = act.reportType ?? 1;
                const cost = waveCosts[reportType] ?? 3;
                const creditText = (count) => `${count} credit${count === 1 ? '' : 's'}`;
                // If a balance was reported earlier, assume the charge and estimate the balance from it.
                if (lastWaveBalance) {
                    lastWaveBalance.charged += cost;
                    lastWaveBalance.timeouts++;
                    const { credits, time, charged, timeouts } = lastWaveBalance;
                    const requestText = timeouts === 1
                        ? 'the timed-out request'
                        : `${timeouts} timed-out requests since then`;
                    console.log(`WAVE credits remaining: probably ${Math.max(0, credits - charged)} (${credits} reported at ${time}, less ${creditText(charged)} probably charged for ${requestText})`);
                }
                else {
                    console.log(`WAVE credits remaining: unknown (the timed-out request probably cost ${creditText(cost)})`);
                }
            }
        }
    };
    // Make a temporary copy of the report. Precondition: report is valid.
    // run.js (doJob) adds jobData, with the temporary directory and the isolation level, to a
    // valid job before it calls doActs.
    let tempReport = JSON.parse(JSON.stringify(report));
    let page = null;
    let { acts } = tempReport;
    // Get the standardization specification.
    const standard = tempReport.standard || 'only';
    // Get the isolation level of test acts.
    const isolation = tempReport.jobData.isolation || 'process';
    // Get the path to a writable temporary directory.
    const { tmpDir } = report.jobData;
    let reportPath;
    // Get a path for temporary reports. The directory is the job's own (run.js), so the name is fixed: one made from the job ID could contain "../" and leave the directory (#231).
    reportPath = path.join(tmpDir, 'report.json');
    // Initialize the count of completed acts.
    let actCount = 0;
    /*
      Checkpoint bookkeeping. Checkpoint mode is on when the job has a checkpoint act; then a
      test act observes the latest checkpoint, and interaction acts since the last checkpoint
      make an implicit one before a test act. In legacy mode (no checkpoint act) every test act
      observes checkpoint 0, as before, and such interaction acts only draw a warning.
    */
    const checkpointMode = acts.some(act => act.type === 'checkpoint');
    const interaction = actDo_1.defaultInteraction;
    // The URL the page most recently navigated to (by a launch or url act) and that act's index.
    let lastNavURL = '';
    let lastLaunchActIndex = null;
    // Indexes of interaction acts and waits since the last navigation (a checkpoint's replay), and
    // of interaction acts since the last checkpoint (what makes a checkpoint necessary).
    let sinceNav = [];
    let dirtySince = [];
    // Adds a warning to the job data.
    const addWarning = (message) => {
        tempReport.jobData.warnings ??= [];
        tempReport.jobData.warnings.push(message);
        console.log(`WARNING: ${message}`);
    };
    /*
      Creates a checkpoint from the live page and returns it, or null on failure. It is called only
      when a page exists and the report has checkpoints, which getCatalog adds with the catalog.
    */
    const checkpointNow = async (name, checkpointActIndex, implicit) => {
        emitProgress({ event: 'checkpointStart', index: tempReport.checkpoints.length, name });
        try {
            const checkpoint = await (0, checkpoint_1.makeCheckpoint)({
                page: page,
                report: tempReport,
                name,
                actIndex: checkpointActIndex,
                implicit,
                launchActIndex: lastLaunchActIndex,
                launchURL: lastNavURL,
                replay: [...sinceNav],
                interaction
            });
            dirtySince = [];
            emitProgress({
                event: 'checkpointEnd',
                index: checkpoint.index,
                name,
                kind: checkpoint.kind,
                elapsedMs: checkpoint.elapsedMs
            });
            return checkpoint;
        }
        catch (error) {
            console.log(`ERROR: Checkpoint ${name} failed (${error.message})`);
            return null;
        }
    };
    // For each act in the temporary report (a numeric index, which a next act may change):
    for (let actIndex = 0; actIndex < acts.length; actIndex++) {
        // If the job has not been aborted:
        if (tempReport?.jobData && !tempReport.jobData.aborted) {
            let act = acts[actIndex];
            const { type, which } = act;
            // #44: signal act start so a consumer can heartbeat and advance a live
            // per-act (per-tool, for test acts) view while the act runs.
            emitProgress({ event: 'actStart', index: actIndex, type, which });
            const actSuffix = type === 'test' ? ` ${which}` : '';
            const message = `>>>> ${type}${actSuffix}`;
            // Log the act.
            console.log(message);
            // If the act is an index changer:
            if (type === 'next') {
                const condition = act.if;
                const logSuffix = condition.length === 3 ? ` ${condition[1]} ${condition[2]}` : '';
                console.log(`>> ${condition[0]}${logSuffix}`);
                // Identify the act to be checked: the last non-next act before this one.
                const ifActIndex = acts.slice(0, actIndex).map(act => act.type !== 'next').lastIndexOf(true);
                // Determine whether its jump condition is true. It is not if there is no such act, or the
                // act has no result: a launch act, or an act that an earlier next act jumped over (#228).
                const ifResult = ifActIndex > -1 ? acts[ifActIndex].result : undefined;
                const truth = ifResult
                    ? (0, exports.isTrue)(ifResult, condition, tempReport.catalog)
                    : [null, false];
                // Add the result to the act.
                act.result = {
                    property: condition[0],
                    relation: condition[1],
                    criterion: condition[2],
                    value: truth[0],
                    jumpRequired: truth[1]
                };
                // If the condition is true:
                if (truth[1]) {
                    // If the performance of acts is to stop:
                    if (act.jump === 0) {
                        // Stop processing acts.
                        break;
                    }
                    // Otherwise, if there is a numerical jump:
                    else if (act.jump) {
                        // Set the act index accordingly (the loop increments it).
                        actIndex += act.jump - 1;
                    }
                    // Otherwise, if there is a named next act:
                    else if (act.next) {
                        // Set the new index to that of the act with that name, or stop if none exists.
                        const nextIndex = acts.findIndex(candidate => candidate.name === act.next);
                        if (nextIndex === -1) {
                            break;
                        }
                        actIndex = nextIndex - 1;
                    }
                }
            }
            // Otherwise, if the act is a launch:
            else if (type === 'launch') {
                // Launch a browser, navigate, optionally make a screenshot, and add the result to the act.
                const imageScale = Number.isFinite(tempReport.imageScale) && tempReport.imageScale > 1
                    ? tempReport.imageScale
                    : 1;
                page = await (0, launch_1.launch)({
                    report: tempReport,
                    actIndex,
                    tempBrowserID: getActBrowserID(tempReport, actIndex),
                    tempURL: getActTargetURL(tempReport, actIndex),
                    xPathNeed: 'none',
                    contextOverrides: imageScale > 1 ? { deviceScaleFactor: imageScale } : {},
                    replay: false
                });
                // If this failed (launch has already logged and, if so configured, aborted):
                if (!page) {
                    // Report this.
                    (0, error_1.addError)(false, false, tempReport, actIndex, 'ERROR: Launch failed');
                }
                // Otherwise, record the navigation for checkpoints: a launch of a page other than the
                // latest checkpoint's calls for a new checkpoint.
                else {
                    lastNavURL = page.url();
                    lastLaunchActIndex = actIndex;
                    sinceNav = [];
                    const latest = tempReport.checkpoints?.at(-1);
                    if (latest && page.url() !== latest.url) {
                        dirtySince.push(actIndex);
                    }
                }
            }
            // Otherwise, if the act is a checkpoint:
            else if (type === 'checkpoint') {
                // If a page exists:
                if (page && tempReport.checkpoints) {
                    // Snapshot it as the checkpoint.
                    const startTime = Date.now();
                    const checkpoint = await checkpointNow(act.which, actIndex, false);
                    act.result = checkpoint
                        ? {
                            success: true,
                            index: checkpoint.index,
                            kind: checkpoint.kind,
                            url: checkpoint.url,
                            title: checkpoint.title,
                            elementCount: checkpoint.elementCount,
                            imageIndexes: checkpoint.imageIndexes,
                            elapsedMs: Date.now() - startTime
                        }
                        : { success: false, error: 'Checkpoint failed' };
                }
                // Otherwise, i.e. if no page exists:
                else {
                    // Report this.
                    (0, error_1.addError)(true, false, tempReport, actIndex, 'ERROR: No page to checkpoint');
                }
            }
            // Otherwise, if the act is a test act:
            else if (type === 'test') {
                // Add a description of the tool to the act.
                act.what = job_1.tools[act.which];
                // Get the start time of the act.
                const startTime = Date.now();
                // Add it to the act.
                act.startTime = startTime;
                // Assign the act to the current checkpoint (0, the launch page, unless checkpoint acts
                // have created later ones), which the child reads as report.activeCheckpoint.
                if (tempReport.checkpoints) {
                    const ownTarget = Boolean(act.launch?.target?.url);
                    // If interaction acts have run since the last checkpoint:
                    if (dirtySince.length) {
                        // In checkpoint mode, make an implicit checkpoint so the act tests the current state.
                        if (checkpointMode && page && !ownTarget) {
                            addWarning(`Implicit checkpoint before act ${actIndex}; add an explicit checkpoint act`);
                            await checkpointNow(`act${actIndex}`, actIndex, true);
                        }
                        // Otherwise, warn that the act tests the launch page, not the current state.
                        else if (!ownTarget) {
                            addWarning(`Test act ${actIndex} follows interaction acts but tests checkpoint 0; add a checkpoint act to test the current page state`);
                        }
                    }
                    // A test act with its own target tests that target, outside the checkpoints.
                    act.checkpoint = ownTarget ? null : tempReport.checkpoints.length - 1;
                    tempReport.activeCheckpoint = act.checkpoint;
                    if (act.checkpoint !== null) {
                        tempReport.checkpoints[act.checkpoint].testActs.push(actIndex);
                    }
                }
                // If the tool tests a URL and the checkpoint was reached by interaction, it cannot
                // observe the checkpoint: prevent the act with the reason.
                // (A checkpoint of null or undefined indexes nothing.)
                const activeCheckpoint = tempReport.checkpoints?.[act.checkpoint];
                if (activeCheckpoint && activeCheckpoint.kind === 'interaction') {
                    const testsURL = job_1.toolInputs[act.which] === 'url'
                        || (['nuVal', 'nuVnu'].includes(act.which) && act.withSource);
                    if (testsURL) {
                        const reason = `Tool ${act.which} tests a URL, not a page state reached by interaction (checkpoint ${act.checkpoint})`;
                        act.data = { prevented: true, error: reason };
                        act.result = standard !== 'no'
                            ? { standardResult: { ...(0, standard_1.getStandardResult)(), prevented: true } }
                            : {};
                        tempReport.jobData.preventions[act.which] = reason;
                        (0, error_1.addError)(true, false, tempReport, actIndex, `ERROR: ${reason}`);
                        act.endTime = Date.now();
                        actCount++;
                        // Record the tool time and signal the end of the act, as for any other test act (#228).
                        const { toolTimes } = tempReport.jobData;
                        toolTimes[act.which] ??= 0;
                        toolTimes[act.which] += Math.round((act.endTime - startTime) / 1000);
                        endTestAct(actIndex, act, 'prevented', act.endTime - startTime);
                        continue;
                    }
                }
                // If the act is to test only the subtrees changed since the previous checkpoint, find
                // them, and give them to the tool (report.scope) if it can restrict itself to them.
                tempReport.scope = null;
                if (act.scope === 'changed') {
                    const changed = (0, scope_1.getChangedRoots)(tempReport, act.checkpoint);
                    const scopable = Boolean(job_1.toolScopes[act.which]);
                    const applied = changed.applied && scopable;
                    act.data = {
                        ...(act.data ?? {}),
                        scope: {
                            requested: 'changed',
                            applied,
                            reason: scopable ? changed.reason : `Tool ${act.which} cannot restrict its tests to subtrees`,
                            roots: changed.roots,
                            pathIDs: changed.pathIDs,
                            commonRoot: changed.commonRoot
                        }
                    };
                    if (applied) {
                        tempReport.scope = { roots: changed.roots, commonRoot: changed.commonRoot };
                    }
                    else {
                        addWarning(`Test act ${actIndex} tests the whole page (${act.data.scope.reason})`);
                    }
                }
                let timedOut = false;
                // Get its time limit, extended by the time that replays may spend on waiting.
                const limitMs = (0, config_1.applyMultiplier)(1000 * (timeLimits[act.which] || 15))
                    + (visitCounts[act.which] ?? 1) * (0, checkpoint_1.getReplayWaitMs)(tempReport, act.checkpoint);
                // The extension of the time limit for time that launches lose to failed attempts and the waits before retries, and its maximum (#253).
                const maxExtensionMs = Math.round(limitMs * config_1.launchRetryAllowance);
                let extensionMs = 0;
                // Adds lost launch time to the extension, up to its maximum, and returns whether the extension grew.
                const extendLimit = (ms) => {
                    const grant = Math.min(Math.max(0, ms), maxExtensionMs - extensionMs);
                    if (grant > 0) {
                        extensionMs += grant;
                        return true;
                    }
                    return false;
                };
                // Describes the time limit that was reached.
                const timeoutDescription = () => {
                    const totalSeconds = Math.round((limitMs + extensionMs) / 1000);
                    const detail = extensionMs
                        ? ` (${Math.round(limitMs / 1000)} plus ${Math.round(extensionMs / 1000)} for launch retries)`
                        : '';
                    return `Timed out at ${totalSeconds} seconds${detail}`;
                };
                // If test acts run in child processes:
                if (isolation === 'process') {
                    let tempReportJSON = JSON.stringify(tempReport);
                    // Save a copy of the temporary report, which the child process will read.
                    await fs.writeFile(reportPath, tempReportJSON);
                    const actResult = await new Promise(resolve => {
                        let closed = false;
                        // Create a child process to perform the act. (fork converts the act index to a
                        // string, which the child parses.)
                        const child = (0, child_process_1.fork)(`${__dirname}/doTestAct`, [reportPath, actIndex]);
                        let killTimer = null;
                        const childStart = Date.now();
                        // When the time limit expires, stop the child process.
                        const onTimeout = () => {
                            if (!timedOut) {
                                timedOut = true;
                                console.log(`ERROR: ${timeoutDescription()}`);
                                child.kill('SIGTERM');
                                killTimer = setTimeout(() => {
                                    if (!closed) {
                                        console.log('ERROR: Failed to exit on SIGTERM from parent');
                                    }
                                    child.kill('SIGKILL');
                                }, 2000);
                            }
                        };
                        // Start a timeout timer for the child process.
                        let timeoutTimer = setTimeout(onTimeout, limitMs);
                        // Clears any current timers.
                        const clearTimers = () => {
                            [timeoutTimer, killTimer].forEach(timer => {
                                if (timer) {
                                    clearTimeout(timer);
                                }
                            });
                        };
                        // If the child process sends a message (normally Act completed):
                        child.on('message', message => {
                            // If the message reports time that a launch lost to failed attempts and retry waits:
                            if (message?.status === 'retryTime') {
                                // Extend the time limit by that time, within the maximum, unless the act has ended.
                                if (!closed && !timedOut && extendLimit(message.ms)) {
                                    clearTimeout(timeoutTimer);
                                    timeoutTimer = setTimeout(onTimeout, Math.max(0, childStart + limitMs + extensionMs - Date.now()));
                                }
                                return;
                            }
                            if (!closed) {
                                closed = true;
                                clearTimers();
                                // Return the message, which procs/doTestAct sends as a TestActMessage.
                                resolve({
                                    kind: 'message',
                                    message: message
                                });
                            }
                        });
                        // If the child process sends an error:
                        child.on('error', error => {
                            if (!closed) {
                                closed = true;
                                clearTimers();
                                // Return the error message.
                                resolve({
                                    kind: 'error',
                                    error: error.message
                                });
                            }
                        });
                        // If the child process closes:
                        child.on('close', (code, signal) => {
                            if (!closed) {
                                closed = true;
                                clearTimers();
                                // Return the exit code, signal, and timeout status.
                                resolve({
                                    kind: 'close',
                                    code,
                                    signal,
                                    timedOut
                                });
                            }
                        });
                    });
                    // Whether the child process failed before writing the report and said so (#217).
                    const childFailure = actResult.kind === 'message'
                        && actResult.message
                        && actResult.message.status === 'error'
                        && ['uncaughtException', 'unhandledRejection'].includes(actResult.message.error)
                        ? actResult.message.error
                        : '';
                    // If the child process sent a message after writing the report:
                    if (actResult.kind === 'message' && !childFailure) {
                        // Get the revised tempReport file.
                        tempReportJSON = await fs.readFile(reportPath, 'utf8');
                        try {
                            // Reassign it to the temporary report.
                            tempReport = JSON.parse(tempReportJSON);
                            // Redefine the acts as those in the revised temporary report.
                            ({ acts } = tempReport);
                        }
                        // If the reassignment fails, leaving the temporary report and its acts unchanged:
                        catch (error) {
                            // Report this.
                            console.log(`ERROR: Tool sent message ${JSON.stringify(actResult.message)}. Report is no longer JSON (${error.message}) but is instead a(n) ${typeof tempReportJSON} of length ${tempReportJSON.length}:\n${tempReportJSON}`);
                            // Report this and that the job was aborted.
                            (0, error_1.addError)(false, true, tempReport, actIndex, `Non-JSON temporary report file after message ${JSON.stringify(actResult.message)}`);
                            // Stop processing acts.
                            break;
                        }
                    }
                    // Otherwise, i.e. if the child process failed or closed abnormally:
                    else {
                        // Report this and, if so configured, that the job was aborted.
                        const { code, error, kind, signal } = actResult;
                        if (kind === 'close' && timedOut) {
                            (0, error_1.addError)(false, abortAssertively, tempReport, actIndex, timeoutDescription());
                        }
                        else if (childFailure) {
                            (0, error_1.addError)(true, abortAssertively, tempReport, actIndex, `Failed with ${childFailure}`);
                        }
                        else if (kind === 'close') {
                            (0, error_1.addError)(true, abortAssertively, tempReport, actIndex, `Closed with code ${code} and signal ${signal}`);
                        }
                        else {
                            (0, error_1.addError)(true, abortAssertively, tempReport, actIndex, `Terminated with error ${error}`);
                        }
                        // If the job was aborted:
                        if (abortAssertively) {
                            // Stop processing acts.
                            break;
                        }
                    }
                }
                // Otherwise, i.e. if test acts run in this process (browser or page isolation):
                else {
                    // Perform the act on the live page (page isolation) or a fresh context, within the
                    // time limit. A tool that overruns cannot be killed in-process; the act is reported
                    // as timed out and the job continues.
                    let timer;
                    let resolveTimeout = () => { };
                    const onTimeout = () => {
                        timedOut = true;
                        resolveTimeout('timedOut');
                    };
                    const actStart = Date.now();
                    const timeout = new Promise(resolve => {
                        resolveTimeout = resolve;
                        timer = setTimeout(onTimeout, limitMs);
                    });
                    // Extend the time limit by any time that a launch of the act loses to failed attempts and retry waits, within the maximum (#253).
                    (0, launch_1.setRetryTimeListener)(ms => {
                        if (!timedOut && extendLimit(ms)) {
                            clearTimeout(timer);
                            timer = setTimeout(onTimeout, Math.max(0, actStart + limitMs + extensionMs - Date.now()));
                        }
                    });
                    try {
                        await Promise.race([
                            (0, testAct_1.performTestAct)({ report: tempReport, actIndex, livePage: isolation === 'page' ? page : null }),
                            timeout
                        ]);
                    }
                    catch (error) {
                        (0, error_1.addError)(true, abortAssertively, tempReport, actIndex, `Tool failed (${error.message.slice(0, 200)})`);
                    }
                    (0, launch_1.setRetryTimeListener)(null);
                    clearTimeout(timer);
                    if (timedOut) {
                        (0, error_1.addError)(false, abortAssertively, tempReport, actIndex, timeoutDescription());
                    }
                    if (abortAssertively && tempReport.jobData.aborted) {
                        break;
                    }
                }
                // Get the (usually revised) act.
                act = acts[actIndex];
                // The scope was for this act only.
                delete tempReport.scope;
                delete tempReport.ruleScopeRoots;
                /*
                  Stamp the act's checkpoint on its standard instances. A test act whose tool failed, or
                  had no page or timed out, keeps any result that the job gave it, and nothing validates
                  that result. So an instance may be a string or a number, and the sloppy-mode original
                  silently left it as it was; strict mode would throw (issue #73, hazard 7). A null
                  instance throws in both.
                */
                if (act.checkpoint !== undefined) {
                    (act.result?.standardResult?.instances ?? []).forEach(instance => {
                        if (['object', 'function'].includes(typeof instance)) {
                            instance.checkpoint = act.checkpoint;
                        }
                    });
                }
                // Add the elapsed time of the tool to the temporary report.
                const time = Math.round((Date.now() - startTime) / 1000);
                const { toolTimes } = tempReport.jobData;
                toolTimes[act.which] ??= 0;
                toolTimes[act.which] += time;
                // If the act was not prevented:
                if (act.data && !act.data.prevented) {
                    const expectations = act.expect;
                    // If the act has expectations:
                    if (expectations) {
                        // Initialize whether they were fulfilled.
                        act.expectations = [];
                        let failureCount = 0;
                        // For each expectation:
                        expectations.forEach(spec => {
                            // Add its result to the act.
                            const truth = (0, exports.isTrue)(act, spec, tempReport.catalog);
                            act.expectations.push({
                                property: spec[0],
                                relation: spec[1],
                                criterion: spec[2],
                                actual: truth[0],
                                passed: truth[1]
                            });
                            if (!truth[1]) {
                                failureCount++;
                            }
                        });
                        act.expectationFailures = failureCount;
                    }
                }
                // #44: signal test-act completion with its outcome — timedOut is the
                // most useful, since doActs already SIGKILLs a timed-out child — and its
                // elapsed time, so consumers need not re-derive them from the report.
                // Log the failure of an act that produced no results.
                endTestAct(actIndex, act, timedOut ? 'timedOut' : act.data && act.data.prevented ? 'prevented' : 'success', Date.now() - startTime);
            }
            // Otherwise, if a current page exists:
            else if (page) {
                // Perform the act on it (a page act replaces the page).
                act.startTime = Date.now();
                page = await (0, actDo_1.doInteractionAct)({ page, report: tempReport, act, actIndex, actCount, interaction });
                // Record the act for checkpoints: a successful url act is a navigation; a move, key
                // press, revelation, or tab switch is an interaction the next checkpoint must replay.
                if (type === 'url' && act.result?.success) {
                    lastNavURL = page.url();
                    sinceNav = [];
                    const latest = tempReport.checkpoints?.at(-1);
                    if (latest && page.url() !== latest.url) {
                        dirtySince.push(actIndex);
                    }
                }
                else if (type === 'shoot') {
                    // This records; it changes nothing that a replay must repeat.
                }
                // A wait changes nothing either, but the acts after it, and the checkpoint, may depend on
                // the time it gave the page, so a replay repeats it. It does not if the wait was in vain,
                // unless it also paused.
                else if (checkpoint_1.waitTypes.includes(type)) {
                    if (act.pause || act.result?.success !== false && act.result?.found !== false) {
                        sinceNav.push(actIndex);
                    }
                }
                else if (act.result && act.result.success !== false) {
                    sinceNav.push(actIndex);
                    dirtySince.push(actIndex);
                }
            }
            // Otherwise, i.e. if no page exists:
            else {
                // Report this.
                (0, error_1.addError)(true, false, tempReport, actIndex, 'ERROR: No page identified');
            }
            // Add the end time to the act.
            act.endTime = Date.now();
            // Increment the act count.
            actCount++;
        }
    }
    console.log('Acts completed');
    // Close any browser shared by the job's launches.
    await (0, launch_1.closeSharedBrowser)();
    // If the job has more than one checkpoint, add the running list of issues across them.
    const flow = (0, flow_1.getFlow)(tempReport);
    if (flow) {
        tempReport.flow = flow;
    }
    // The per-checkpoint structure diffs were job-time; flow holds them now.
    (tempReport.checkpoints ?? []).forEach(checkpoint => {
        delete checkpoint.structure;
    });
    // If the results were standardized:
    if (['also', 'only'].includes(standard)) {
        // If the native results are not to be included in the report:
        if (standard === 'only') {
            // Remove them.
            tempReport.acts.forEach(act => {
                if (act.result?.nativeResult) {
                    delete act.result.nativeResult;
                }
            });
        }
        // If a catalog was created:
        if (tempReport.catalog) {
            let { catalog } = tempReport;
            // Get its element count: every entry ever made (checkpoint entries and stubs), since a
            // checkpoint's uncited entries are pruned when the next checkpoint is made.
            const elementCount = tempReport.catalogNextIndex ?? Object.keys(catalog).length;
            // Prune it, removing elements with no reported violations.
            (0, catalog_1.pruneCatalog)(tempReport);
            ({ catalog } = tempReport);
            // Get properties of the pruned catalog.
            const textCount = Object.values(catalog).filter(entry => entry.text).length;
            const linkableTextCount = Object.values(catalog).filter(entry => entry.textLinkable).length;
            const entryCount = Object.keys(catalog).length;
            // Initialize a collection of data on it.
            const catalogData = {
                elementCount,
                entryCount,
                checkpoints: {},
                text: {
                    count: textCount,
                    countPercent: Math.round(100 * textCount / entryCount),
                    linkableCount: linkableTextCount,
                    linkablePercent: Math.round(100 * linkableTextCount / textCount)
                },
                tools: {}
            };
            // For each checkpoint, count its catalog entries before and after pruning.
            (tempReport.checkpoints ?? []).forEach(checkpoint => {
                catalogData.checkpoints[checkpoint.index] = {
                    elementCount: checkpoint.elementCount,
                    entryCount: Object.values(catalog).filter(entry => entry.checkpoint === checkpoint.index).length
                };
            });
            const { acts } = tempReport;
            // For each act:
            for (const act of acts) {
                // If it is a test act:
                if (act.type === 'test') {
                    const { which } = act;
                    // Initialize an entry for it if necessary.
                    catalogData.tools[which] ??= {
                        instanceCount: 0,
                        catalogCount: 0,
                        catalogPercent: null
                    };
                    const actCatalogData = catalogData.tools[which];
                    const instances = act.result?.standardResult?.instances ?? [];
                    // For each standard instance in the act:
                    for (const instance of instances) {
                        // Increment the instance count.
                        actCatalogData.instanceCount++;
                        const catalogIndex = instance?.catalogIndex;
                        // If the instance has a catalog index (an index of '0' counts):
                        if (catalogIndex !== undefined && catalogIndex !== '') {
                            // Increment the catalog count.
                            actCatalogData.catalogCount++;
                        }
                    }
                    const { catalogCount, instanceCount } = actCatalogData;
                    // If there are any instances:
                    if (instanceCount) {
                        // Add the catalog percentage to the tool data.
                        actCatalogData.catalogPercent = Math.round(100 * catalogCount / instanceCount);
                    }
                }
            }
            // Add the catalog data to the temporary report.
            tempReport.jobData.catalogData = catalogData;
        }
    }
    // Delete the temporary temporary report file.
    await fs.rm(reportPath, { force: true });
    // Return the temporary report.
    return tempReport;
};
exports.doActs = doActs;
