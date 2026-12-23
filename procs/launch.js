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
exports.launch = exports.setRetryTimeListener = exports.preparePage = exports.goTo = exports.maskIPAddresses = exports.classifyRefusal = exports.browserClose = exports.closeSharedBrowser = exports.getSharedBrowser = exports.setSharedBrowser = exports.wait = void 0;
const error_1 = require("./error");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const promises_1 = require("dns/promises");
const { posix: posixPath } = require('path');
const headedBrowser = process.env.HEADED_BROWSER === 'true';
// Two flavors of Playwright:
// - `playwrightCore`: the upstream Playwright SDK with no plugins attached.
// - `playwrightExtra`: the playwright-extra wrapper. `run.js` registers
//   puppeteer-extra-plugin-stealth on its `chromium` only (the plugin is
//   Chromium-specific by design — see comment in run.js).
// At launch time we pick the flavor per call: Chromium with stealth enabled
// goes through playwright-extra, every other case (Chromium with stealth
// disabled, WebKit, Firefox) goes through plain Playwright.
const playwrightCore = require("playwright");
const playwrightExtra = require("playwright-extra");
const job_1 = require("./job");
const settle_1 = require("./settle");
// The in-page script defining window.getXPath.
const xPathScript_1 = require("./xPathScript");
// Deployment options (navigation, scanner identity, pre-scan scroll, outbound proxy).
const config_1 = require("./config");
// CONSTANTS
// Whether to log page-context log messages.
const debug = process.env.DEBUG === 'true';
// Strings in log messages indicating errors.
const errorWords = [
    'but not used',
    'content security policy',
    'deprecated',
    'error',
    'exception',
    'expected',
    'failed',
    'invalid',
    'missing',
    'non-standard',
    'not supported',
    'refused',
    'requires',
    'sorry',
    'suspicious',
    'unrecognized',
    'violates',
    'warning'
];
// Seconds to wait between actions.
const waits = Number(process.env.WAITS) ?? 0;
const abortAssertively = process.env.ABORT_ASSERTIVELY === 'true';
// Whether to launch Chromium without its sandbox. The sandbox requires
// unprivileged user-namespace cloning, which the default container seccomp
// policies and some hardened hosts prohibit. Setting
// TESTARO_CHROMIUM_NO_SANDBOX=true permits Chromium to run in such
// environments; the alternative is to run the container with a seccomp
// profile that permits user-namespace cloning. Applies only to Chromium;
// WebKit and Firefox have no equivalent option.
const chromiumNoSandbox = process.env.TESTARO_CHROMIUM_NO_SANDBOX === 'true';
// FUNCTIONS
// Waits.
const wait = (ms, signal) => {
    return new Promise(resolve => {
        if (signal?.aborted) {
            resolve('');
            return;
        }
        let timer;
        const onAbort = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', onAbort);
            resolve('');
        };
        timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve('');
        }, ms);
        signal?.addEventListener('abort', onAbort, { once: true });
    });
};
exports.wait = wait;
// Removes any trailing slashes from a URL, for redirection comparison.
const deSlash = (url) => (url || '').replace(/\/+$/, '');
// Close a browser context and/or its browser, if they exist.
// Grace period for browser-close operations. Chromium can acknowledge a page
// close without performing it when the close races a navigation commit
// (https://issues.chromium.org/issues/536385539, observed on pages that
// navigate via meta refresh during testing); the close promise then never
// settles — it neither resolves nor rejects — so an unguarded await would
// hang the act forever. Errors are discarded, as before.
const CLOSE_GRACE_MS = 10000;
const settleWithin = (promise) => Promise.race([
    promise.catch(error => { }),
    new Promise(resolve => {
        const timer = setTimeout(resolve, CLOSE_GRACE_MS);
        // Do not keep the process alive for an abandoned close.
        if (typeof timer.unref === 'function') {
            timer.unref();
        }
    })
]);
// Returns the origin of a URL, or an empty string if it has none.
const getOrigin = (url) => {
    try {
        const { origin } = new URL(url);
        return origin === 'null' ? '' : origin;
    }
    catch {
        return '';
    }
};
/*
  Makes the pages of a browser context identify the scanner to the site being tested, with an
  X-YRA-Scanner request header.

  The header cannot be an extra HTTP header of the context, which Playwright adds to every
  request. On a request to another origin made in CORS mode (a web font, a fetch or
  XMLHttpRequest call, a module script, a link or script with a crossorigin attribute), a
  header that is not CORS-safelisted obliges the browser to ask the server's permission first,
  in a preflight request. Servers that have never heard of the header refuse, and the browser
  blocks the request, so the page would be tested without its fonts and with its calls to
  other origins failing (issue #205).

  So the header is added only to requests that reach the site being tested and that can cause
  no preflight:
  - a navigation of the page, with its redirects;
  - a navigation of a frame to the origin of the page;
  - a request to the origin of the page by a document of that origin.

  This requires routing every request of the context through this process, which costs a
  little time per request and disables the browser's HTTP cache. It is done only when a
  scanner identity is configured.
*/
const identifyScanner = async (browserContext, scannerId) => {
    await browserContext.route('**/*', async (route, request) => {
        let isIdentifiable = false;
        try {
            const frame = request.frame();
            const mainFrame = frame.page().mainFrame();
            const pageOrigin = getOrigin(mainFrame.url());
            const requestOrigin = getOrigin(request.url());
            // If the request is a navigation:
            if (request.isNavigationRequest()) {
                // Identify the scanner if the page is navigating or a frame is navigating to its origin.
                isIdentifiable = frame === mainFrame || Boolean(requestOrigin) && requestOrigin === pageOrigin;
            }
            // Otherwise, i.e. if it is a request for a resource:
            else {
                // Identify the scanner if a document of the origin of the page is requesting from it.
                isIdentifiable = Boolean(requestOrigin)
                    && requestOrigin === pageOrigin
                    && requestOrigin === getOrigin(frame.url());
            }
        }
        // If the request has no frame (a request by a service worker) or the page has closed:
        catch {
            // Do not identify the scanner.
        }
        // Let the request proceed, with the header if applicable. The page may close meanwhile.
        await route.continue(isIdentifiable ? { headers: { ...request.headers(), 'X-YRA-Scanner': scannerId } } : {}).catch(() => { });
    });
};
/*
  The browser shared by the launches of a job under browser or page isolation, if any. When set,
  launchOnce creates contexts in it instead of launching browsers, and browserClose closes only
  the context of a page it owns. The job closes it with closeSharedBrowser at its end.
*/
let sharedBrowser = null;
let sharedBrowserID = '';
const setSharedBrowser = (browser, browserID) => {
    sharedBrowser = browser;
    sharedBrowserID = browserID;
};
exports.setSharedBrowser = setSharedBrowser;
const getSharedBrowser = () => sharedBrowser;
exports.getSharedBrowser = getSharedBrowser;
const closeSharedBrowser = async () => {
    if (sharedBrowser) {
        const browser = sharedBrowser;
        sharedBrowser = null;
        sharedBrowserID = '';
        await settleWithin(browser.close());
    }
};
exports.closeSharedBrowser = closeSharedBrowser;
const browserClose = async (page) => {
    if (page) {
        // Get the context (i.e. window) of the page and the browser of the context. These are methods, not properties; referencing them as properties made this function silently fail to close anything, because a function object has no close method and the resulting TypeError was caught and discarded.
        const browserContext = page.context();
        if (browserContext) {
            // The browser is null for a context not owned by a browser, such as a persistent context.
            const browser = browserContext.browser();
            await settleWithin(browserContext.close());
            // Close the browser too, unless the job shares it.
            if (browser && browser !== sharedBrowser) {
                await settleWithin(browser.close());
            }
        }
    }
};
exports.browserClose = browserClose;
// Normalizes a file URL in case it has the Windows path format.
const normalizeURL = (url) => {
    // If a URL was provided:
    if (url) {
        // If it is that of a local file:
        if (url.toLowerCase().startsWith('file:')) {
            let path = url.replace(/^file:\/+/i, '');
            path = path.replace(/\\/g, '/');
            // Collapse redundant slashes and resolve . and .. segments, so a URL built
            // with a relative prefix (e.g. .../procs/../target) compares equal to the
            // absolute URL the browser reports.
            path = posixPath.normalize('/' + path).replace(/^\//, '');
            // Return the URL normalized.
            return 'file:///' + path;
        }
        // Otherwise, i.e. if it is not that of a local file:
        else {
            // Return it.
            return url;
        }
    }
    // Otherwise, i.e. if no URL was provided:
    else {
        // Return this.
        return undefined;
    }
};
// Returns which edge platform, if any, sent a 403 response, from its headers (with lower-case names, as Playwright gives them) (#252).
const classifyRefusal = (headers) => {
    if ((headers['cf-mitigated'] || '').toLowerCase() === 'challenge') {
        return 'cloudflareChallenge';
    }
    if ((headers['server'] || '').toLowerCase() === 'cloudflare' || headers['cf-ray']) {
        return 'cloudflareBlock';
    }
    if (headers['x-akamai-transformed']) {
        return 'akamai';
    }
    return 'other';
};
exports.classifyRefusal = classifyRefusal;
// Returns a text with its IPv4 and IPv6 addresses masked, because a refusal page may show the address of the worker, and reports may be published (#252).
const maskIPAddresses = (text) => text
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]')
    .replace(/\b(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}\b/gi, match => /[0-9a-f]/i.test(match) ? '[IP]' : match);
exports.maskIPAddresses = maskIPAddresses;
// Returns the headers of a refusal for its diagnostic data, with only the names of any cookies, because their values may be credentials issued to the worker.
const getRejectionHeaders = (headers) => {
    const safeHeaders = { ...headers };
    if (safeHeaders['set-cookie']) {
        safeHeaders['set-cookie'] = safeHeaders['set-cookie']
            .split('\n')
            .map(cookie => cookie.split('=')[0].trim())
            .join('; ');
    }
    return safeHeaders;
};
// Returns the kind of a navigation error that is not a response: a timeout, a host that cannot be resolved, or another failure. Whether a host can be resolved is checked directly, not inferred from the error message, which differs among browser types; behind a proxy, which resolves hosts itself, it is not checked.
const getErrorKind = async (error, url) => {
    if (error.name === 'TimeoutError') {
        return 'timeout';
    }
    if (/^https?:/.test(url) && !(process.env.TESTARO_PROXY || '').trim()) {
        try {
            await (0, promises_1.lookup)(new URL(url).hostname);
        }
        catch (lookupError) {
            if (lookupError.code === 'ENOTFOUND') {
                return 'unresolvableHost';
            }
        }
    }
    return 'other';
};
// Visits a URL and returns whether the visit succeeded and, if not, why not.
const goTo = async (report, page, url, timeout, waitUntil) => {
    // If the URL is that of a local file:
    if (url.startsWith('file://')) {
        const filePath = url.replace(/^file:\/+/, '/');
        const projectRoot = path.resolve(__dirname, '..');
        // If the path is not absolute (inside the project or existing on disk), it is relative to
        // the project root (file://validation/…), as job files write it: make it absolute.
        if (!filePath.startsWith(`${projectRoot}/`) && !fs.existsSync(filePath)) {
            url = `file://${projectRoot}/${filePath.replace(/^\/+/, '')}`;
        }
        else {
            url = `file://${filePath}`;
        }
    }
    // Visit the URL.
    const startTime = Date.now();
    try {
        const response = await page.goto(url, {
            timeout,
            waitUntil
        });
        report.jobData.visitLatency += Math.round((Date.now() - startTime) / 1000);
        const httpStatus = response.status();
        // If the response status was normal or the URL points to a local file:
        if ([200, 304].includes(httpStatus) || url.startsWith('file:')) {
            const actualURL = page.url();
            const actualNorm = actualURL.startsWith('file:') ? normalizeURL(actualURL) : actualURL;
            const urlNorm = url.startsWith('file:') ? normalizeURL(url) : url;
            const title = await page.title();
            // If the browser was redirected in violation of a strictness requirement:
            if (report.strict && deSlash(actualNorm) !== deSlash(urlNorm)) {
                // Return an error.
                console.log(`ERROR: Visit to ${url} redirected to ${actualURL}`);
                return {
                    success: false,
                    error: 'badRedirection',
                    failureKind: 'redirect',
                    status: httpStatus
                };
            }
            // Otherwise, if the browser was redirected to a CAPTCHA barrier:
            else if ([urlNorm, title].some(identifier => identifier.includes('captcha'))) {
                // Return this.
                console.log(`ERROR: Visit to ${url} redirected to CAPTCHA barrier (${actualURL})`);
                return {
                    success: false,
                    error: 'captchaBarrier',
                    failureKind: 'captcha',
                    status: httpStatus
                };
            }
            // Otherwise, i.e. if no prohibited redirection occurred:
            else {
                // Press the Escape key to dismiss any modal dialog.
                await page.keyboard.press('Escape');
                // Return the result of the navigation.
                return {
                    success: true
                };
            }
        }
        // Otherwise, if the response status was prohibition:
        else if (httpStatus === 403) {
            // Collect diagnostic data from the response and classify the refusal.
            let rejectionData = { status: 403 };
            let refusalClass = 'other';
            try {
                const headers = await response.allHeaders();
                refusalClass = (0, exports.classifyRefusal)(headers);
                rejectionData.refusalClass = refusalClass;
                rejectionData.server = headers['server'] || '';
                rejectionData.cfRay = headers['cf-ray'] || '';
                rejectionData.via = headers['via'] || '';
                rejectionData.xAkamai = headers['x-akamai-transformed'] || '';
                rejectionData.xSucuri = headers['x-sucuri-id'] || '';
                rejectionData.xWaf = headers['x-waf-event-info'] || '';
                // The user agent actually sent, and the title and start of the text of the refusal page, which may name the refusing service and a reference number (#252).
                rejectionData.userAgent = (await response.request().allHeaders())['user-agent'] || '';
                rejectionData.title = (0, exports.maskIPAddresses)(await page.title());
                const pageText = await page.evaluate(() => document.body?.innerText || '');
                rejectionData.text = (0, exports.maskIPAddresses)(pageText.replace(/\s+/g, ' ').trim()).slice(0, 500);
                rejectionData.headers = getRejectionHeaders(headers);
            }
            catch { }
            // Log this with the data.
            console.log(`ERROR: Visit to ${url} prohibited (status 403, refusal class ${refusalClass})`);
            console.log(`Rejection data: ${JSON.stringify(rejectionData, null, 2)}`);
            // Return the prohibition and the data.
            return {
                success: false,
                error: 'status403',
                failureKind: 'status',
                status: 403,
                refusalClass,
                rejectionData
            };
        }
        // Otherwise, if the response status was rejection of excessive requests:
        else if (httpStatus === 429) {
            const retryHeader = response.headers()['retry-after'];
            let waitSeconds = 5;
            if (retryHeader) {
                waitSeconds = Number.isNaN(Number(retryHeader))
                    ? Math.ceil((new Date(retryHeader) - new Date()) / 1000)
                    : Number(retryHeader);
            }
            // Return this.
            console.log(`ERROR: Visit to ${url} rate-limited (status 429); retry after ${waitSeconds} sec.`);
            return {
                success: false,
                error: `status429/retryAfterSeconds=${waitSeconds}`,
                failureKind: 'status',
                status: 429,
                retryAfterSeconds: waitSeconds
            };
        }
        // Otherwise, if the response status was a suspension:
        else if (httpStatus === 202) {
            // Return this.
            console.log(`ERROR: Visit to ${url} suspended (status 202)`);
            return {
                success: false,
                error: 'status202',
                failureKind: 'status',
                status: 202
            };
        }
        // Otherwise, i.e. if the response status was otherwise abnormal:
        else {
            // Return an error.
            report.jobData.visitRejectionCount++;
            return {
                success: false,
                error: `ERROR: Visit to ${url} got status ${httpStatus}`,
                failureKind: 'status',
                status: httpStatus,
                ...(httpStatus === 401 ? { authChallenge: Boolean(response.headers()['www-authenticate']) } : {})
            };
        }
    }
    catch (error) {
        if (debug) {
            console.log(`ERROR visiting ${url} (${error.message.slice(0, 200)})`);
        }
        return {
            success: false,
            error: `ERROR visiting ${url} (${error.message.slice(0, 200)})`,
            failureKind: await getErrorKind(error, url)
        };
    }
};
exports.goTo = goTo;
// Path of the dom-accessibility-api bundle.
const nameComputationPath = require.resolve('../dist/nameComputation.js');
// Defines the accessible-name window methods in the page. Runs inside the page: closure-free.
const installAccessibleName = () => {
    // Add a window method to compute the accessible name of an element.
    window.getAccessibleName = element => {
        const nameIsComputable = element?.nodeType === Node.ELEMENT_NODE
            && typeof window.computeAccessibleName === 'function';
        return nameIsComputable ? window.computeAccessibleName(element) : '';
    };
    // Add a window method to return a standard proto-instance.
    window.getProtoInstance = (element, ruleID, what, count = 1, ordinalSeverity, summaryTagName = '', outcome = 'failed') => {
        // If an element has been specified:
        if (element) {
            // Get its properties.
            return {
                ruleID,
                what,
                count,
                ordinalSeverity,
                outcome,
                pathID: window.getXPath(element)
            };
        }
        // Otherwise, i.e. if no element has been specified, return a summary instance.
        return {
            ruleID,
            what,
            count,
            ordinalSeverity,
            outcome
        };
    };
};
const accessibleNameSource = `(${installAccessibleName.toString()})();`;
// Prepares an already loaded page (the live page of a checkpoint, under page isolation) for a
// tool, as launchOnce prepares a page it creates: XPath script or attributes, and accessible
// names. Evaluates scripts rather than adding script elements, so the DOM is unchanged.
const preparePage = async (page, { xPathNeed = 'script', needsAccessibleName = false } = {}) => {
    if (xPathNeed !== 'none') {
        await page.evaluate(xPathScript_1.getXPathSource);
    }
    if (xPathNeed === 'attribute') {
        await page.evaluate(() => {
            // The elements in open shadow roots are included (#267).
            window.getComposedElements().forEach(element => {
                element.setAttribute('data-xpath', window.getXPath(element));
            });
        });
    }
    if (needsAccessibleName) {
        const nameComputationSource = await fs.promises.readFile(nameComputationPath, 'utf8');
        await page.evaluate(nameComputationSource);
        await page.evaluate(accessibleNameSource);
    }
};
exports.preparePage = preparePage;
// Creates a browser, context, and page; navigates to a URL; and returns the page.
const launchOnce = async (opts) => {
    // Get the arguments.
    const { relaxWait = 'no', // no, partly, fully
    report = {}, actIndex = 0, tempBrowserID = '', tempURL = '', headEmulation = 'high', // low, high
    xPathNeed = 'script', // own, script, attribute, none
    needsAccessibleName = false, 
    // Extra Playwright context options (e.g. deviceScaleFactor for device-pixel page
    // images), spread last so they win over the defaults.
    contextOverrides = {}, 
    // Whether to replay the active checkpoint's acts after navigating (test-act launches).
    replay = true, 
    // An optional hook to prepare the page before replaying checkpoint interactions.
    beforeReplay, 
    // Whether this launch owns a browser and must not use or replace the job's shared browser.
    independentBrowser = false, signal } = opts;
    const act = report.acts[actIndex] ?? {};
    const { device } = report;
    const deviceID = device?.id;
    const browserID = tempBrowserID || report.browserID || '';
    const url = normalizeURL(tempURL || report.target?.url || '');
    let page;
    let browser, browserContext;
    let closedPage, closedContext, closedBrowser;
    let cleanupPromise = Promise.resolve();
    // The structured facts about a failure, if the launch fails, returned with its message.
    let failure = {};
    const cleanupResources = () => {
        cleanupPromise = cleanupPromise.catch(() => { }).then(async () => {
            if (page && page !== closedPage) {
                await (0, exports.browserClose)(page);
                closedPage = page;
                closedContext = browserContext;
                if (browser !== sharedBrowser) {
                    closedBrowser = browser;
                }
            }
            else {
                if (browserContext && browserContext !== closedContext) {
                    await settleWithin(browserContext.close());
                    closedContext = browserContext;
                }
                if (browser && browser !== sharedBrowser && browser !== closedBrowser) {
                    await settleWithin(browser.close());
                    closedBrowser = browser;
                }
            }
        });
        return cleanupPromise;
    };
    const onAbort = () => {
        cleanupResources().catch(() => { });
    };
    // If the specified browser and device types and URL are valid:
    if ((0, job_1.isBrowserID)(browserID) && (0, job_1.isDeviceID)(deviceID) && (0, job_1.isURL)(url)) {
        // Unless the launch is for a test act, whose target applies only to that act, replace the report target URL with the specified URL.
        if (act.type !== 'test') {
            report.target.url = url;
        }
        // Resolve whether to run with stealth evasions. Defaults to true (the
        // historical behavior). `report.stealth === false` opts out — useful
        // for sites whose anti-bot heuristics react badly to stealth's patches,
        // or when reproducing a real user agent's exact JS environment matters.
        // Stealth only ever applies to Chromium; WebKit and Firefox always use
        // plain Playwright regardless of the `stealth` field.
        const useStealth = browserID === 'chromium' && report.stealth !== false;
        const playwright = useStealth ? playwrightExtra : playwrightCore;
        // Create a browser of the specified or default type.
        const browserType = playwright[browserID];
        // Define the browser-option args, depending on the browser type and head-emulation level.
        const browserOptionArgs = [];
        if (browserID === 'chromium') {
            browserOptionArgs.push('--disable-dev-shm-usage');
            // `--disable-blink-features=AutomationControlled` is a stealth-only
            // arg: it hides the automation flag that stealth's other evasions
            // assume is hidden. When stealth is opted out, leave the flag off
            // so the browser presents an honest automation profile.
            if (useStealth) {
                browserOptionArgs.push('--disable-blink-features=AutomationControlled');
            }
            if (headEmulation === 'high') {
                browserOptionArgs.push('--disable-gpu', '--disable-software-rasterizer', '--force-device-scale-factor=1', '--disable-default-apps', '--disable-extensions', '--disable-sync', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-networking', '--force-color-profile=srgb', '--disable-features=TranslateUI,VizDisplayCompositor', '--disable-ipc-flooding-protection', '--disable-logging', '--disable-permissions-api', '--disable-notifications', '--disable-popup-blocking');
            }
        }
        // Get the browser options.
        const browserOptions = {
            logger: {
                isEnabled: () => false,
                log: (name, severity, message) => {
                    if (['warning', 'error'].includes(severity)) {
                        console.log(`${severity.toUpperCase()}: ${message.slice(0, 200)}`);
                    }
                }
            },
            headless: !headedBrowser,
            slowMo: waits || 0,
            args: browserOptionArgs
        };
        // If launching Chromium without its sandbox was specified:
        if (browserID === 'chromium' && chromiumNoSandbox) {
            // Disable the sandbox.
            browserOptions.chromiumSandbox = false;
        }
        // Route the browser through the outbound proxy, if one is configured.
        const { args: proxyArgs = [], ...proxyOptions } = (0, config_1.getProxyLaunchOptions)(browserID);
        browserOptionArgs.push(...proxyArgs);
        Object.assign(browserOptions, proxyOptions);
        // If the job specifies a branded Chromium channel (chrome or msedge), run that installed
        // browser instead of the bundled Chromium build; bundled or absent keeps the default.
        const { browserChannel } = report;
        if (browserID === 'chromium' && browserChannel && browserChannel !== 'bundled') {
            browserOptions.channel = browserChannel;
        }
        signal?.addEventListener('abort', onAbort, { once: true });
        try {
            if (signal?.aborted) {
                throw new Error('Aborted');
            }
            // Unless the launch owns its browser, use the job's shared browser if it exists and is of
            // the specified type; otherwise create a browser and share it if the job shares browsers.
            if (!independentBrowser && sharedBrowser && sharedBrowserID === browserID
                && sharedBrowser.isConnected()) {
                browser = sharedBrowser;
            }
            else {
                browser = await browserType.launch(browserOptions);
                if (!independentBrowser && report.jobData?.isolation && report.jobData.isolation !== 'process') {
                    if (sharedBrowser) {
                        await settleWithin(sharedBrowser.close());
                    }
                    sharedBrowser = browser;
                    sharedBrowserID = browserID;
                }
            }
            if (signal?.aborted) {
                throw new Error('Aborted');
            }
            // Create a context (i.e. window) for it.
            // The device was validated (isValidJob), and its windowOptions are Playwright context options.
            const contextOptions = {
                ...device.windowOptions,
                userAgent: device.windowOptions.userAgent
                    || 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36',
                viewport: device.windowOptions.viewport || { width: 1920, height: 1080 },
                locale: 'en-US',
                timezoneId: 'America/Los_Angeles',
                extraHTTPHeaders: {
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Accept-Encoding': 'gzip, deflate, br',
                    'DNT': '1'
                    /*
                      No header here may be one that is not CORS-safelisted: Playwright adds these to
                      every request, and such a header makes every cross-origin CORS request of the page
                      fail its preflight (issue #205). Upgrade-Insecure-Requests was one; browsers send it
                      themselves on navigations. The scanner identity is another; see identifyScanner.
                    */
                },
                // Caller-specified context options (see contextOverrides above).
                ...contextOverrides
            };
            browserContext = await browser.newContext(contextOptions);
            if (signal?.aborted) {
                throw new Error('Aborted');
            }
            // Prevent default timeouts.
            browserContext.setDefaultTimeout(0);
            // If a scanner identity is configured (job scannerId or SCANNER_ID):
            const scannerId = (0, config_1.getScannerId)(report);
            if (scannerId) {
                // Make the pages of the context identify the scanner to the site being tested.
                await identifyScanner(browserContext, scannerId);
            }
            // When a page (i.e. tab) is added to the browser context (i.e. window):
            browserContext.on('page', async (page) => {
                // Ensure the report has a jobData property.
                report.jobData ??= {};
                const { jobData } = report;
                jobData.logCount ??= 0;
                jobData.logSize ??= 0;
                jobData.errorLogCount ??= 0;
                // Record the requests under way, for waiting until the page settles.
                (0, settle_1.trackRequests)(page);
                // When an error is thrown, increment the count of logging errors.
                page.on('crash', () => {
                    jobData.errorLogCount++;
                    console.log('Page crashed');
                });
                page.on('pageerror', () => {
                    jobData.errorLogCount++;
                });
                page.on('requestfailed', () => {
                    jobData.errorLogCount++;
                });
                // When the page emits a message:
                page.on('console', msg => {
                    const msgText = msg.text();
                    // If debugging is on:
                    if (debug) {
                        // Log the start of the message on the console.
                        console.log(`\n${msgText.slice(0, 3000)}`);
                    }
                    // Add statistics on the message to the report.
                    const msgTextLC = msgText.toLowerCase();
                    const msgLength = msgText.length;
                    jobData.logCount++;
                    jobData.logSize += msgLength;
                    if (errorWords.some(word => msgTextLC.includes(word))) {
                        jobData.errorLogCount++;
                        jobData.errorLogSize += msgLength;
                    }
                    const msgLC = msgText.toLowerCase();
                    if (msgText.includes('403') && (msgLC.includes('status')
                        || msgLC.includes('prohibited'))) {
                        jobData.prohibitedCount++;
                    }
                });
            });
            // Create a page (tab) of the context (window).
            page = await browserContext.newPage();
            if (signal?.aborted) {
                throw new Error('Aborted');
            }
            // Add a script to the page to mask automation detection.
            await page.addInitScript(() => {
                Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
                window.chrome = { runtime: {} };
                Object.defineProperty(navigator, 'plugins', {
                    get: () => [1, 2, 3, 4, 5]
                });
                Object.defineProperty(navigator, 'languages', {
                    get: () => ['en-US', 'en']
                });
            });
            // If an XPath computation script is required:
            if (xPathNeed !== 'none') {
                // Add the shared script to the page to add a window method to get the XPath of an element.
                await page.addInitScript({ content: xPathScript_1.getXPathSource });
            }
            // If an accessible-name computation script is needed:
            if (needsAccessibleName) {
                // Add the dom-accessibility-api script to the page to compute an accessible name.
                await page.addInitScript({ path: nameComputationPath });
                // Add the script defining the accessible-name window methods.
                await page.addInitScript({ content: accessibleNameSource });
            }
            // Base the wait on the need of the tool, the configured load state (job navigation
            // property or NAV_WAIT_UNTIL; networkidle by default), and the retry history: a partial
            // relaxation steps one load state looser, a full one waits only for domcontentloaded.
            const navigation = (0, config_1.getNavigation)(report);
            let waitUntil = xPathNeed === 'none' ? 'domcontentloaded' : navigation.waitUntil;
            if (relaxWait === 'partly') {
                waitUntil = config_1.waitStates[Math.min(config_1.waitStates.indexOf(waitUntil) + 1, config_1.waitStates.length - 1)];
            }
            if (relaxWait === 'fully') {
                waitUntil = 'domcontentloaded';
            }
            // Navigate to the specified URL and wait for the stability required by the next action.
            const navResult = await (0, exports.goTo)(report, page, url, navigation.timeout, waitUntil);
            if (signal?.aborted) {
                throw new Error('Aborted');
            }
            // If the navigation succeeded:
            if (navResult.success) {
                // If the job asks for a full-height scroll (job scroll property or PRESCAN_SCROLL), scroll
                // the page in viewport steps so lazily loaded content is present before cataloguing,
                // imaging, and each tool, then return to the top. Bounded in steps so an infinite scroll
                // cannot hang the launch; never throws.
                if ((0, config_1.getScroll)(report)) {
                    try {
                        const viewportHeight = (await page.evaluate(() => window.innerHeight)) || 800;
                        for (let step = 0, y = 0; step < 25; step++, y += viewportHeight) {
                            const atBottom = await page.evaluate(dy => {
                                window.scrollTo(0, dy);
                                return dy + window.innerHeight >= document.body.scrollHeight;
                            }, y);
                            await page.waitForTimeout(120);
                            if (atBottom) {
                                break;
                            }
                        }
                        await page.evaluate(() => window.scrollTo(0, 0));
                        await page.waitForTimeout(250);
                    }
                    catch (error) {
                        console.log(`ERROR: Pre-scan scroll failed (${error.message})`);
                    }
                }
                // If the launch is for a test act at a checkpoint reached by interaction or after a wait:
                const checkpoint = report.checkpoints?.[report.activeCheckpoint];
                if (checkpoint?.replay.length && replay) {
                    if (beforeReplay) {
                        await beforeReplay(page);
                    }
                    // Re-enact the acts that reached the checkpoint, before any XPath stamping, so that
                    // elements the acts reveal or create are stamped like the rest. A failure closes
                    // the page and reports the act, so launch() can retry or give up.
                    // Required here, not imported: actDo requires this module (issue #73, hazard 2).
                    const { replayActs } = require('./actDo');
                    const { getDomDigest } = require('./checkpoint');
                    let replayResult;
                    try {
                        replayResult = await replayActs(page, report, checkpoint);
                    }
                    // A replay failure is deterministic: mark it so that it is not retried.
                    catch (error) {
                        failure = { failureKind: 'replay' };
                        throw error;
                    }
                    page = replayResult.page;
                    const digest = await getDomDigest(page);
                    act.data ??= {};
                    /*
                      A job may give a test act a primitive data property, which job validation does not
                      reject. Before this file was strict (issue #73), assigning to a property of it was
                      silently ignored; the typeof test keeps that behavior.
                    */
                    if (['object', 'function'].includes(typeof act.data))
                        act.data.replay = {
                            checkpoint: checkpoint.index,
                            acts: replayResult.actCount,
                            elapsedMs: replayResult.elapsedMs,
                            fidelity: checkpoint.domDigest
                                ? (digest === checkpoint.domDigest ? 'exact' : 'divergent')
                                : 'unknown'
                        };
                }
                // If XPath attributes are needed:
                if (xPathNeed === 'attribute') {
                    // Use the added script to add them.
                    await page.evaluate(() => {
                        // The elements in open shadow roots are included (#267).
                        const elements = window.getComposedElements();
                        elements.forEach(element => {
                            element.setAttribute('data-xpath', window.getXPath(element));
                        });
                    });
                }
                // If the launch was for an act:
                if (act) {
                    // Add the actual URL to the act.
                    act.actualURL = page.url();
                }
            }
            // Otherwise, i.e. if the navigation failed:
            else {
                // Keep the structured facts about the failure (goTo has logged any rejection data).
                const { failureKind, status, refusalClass, authChallenge, retryAfterSeconds, rejectionData } = navResult;
                failure = { failureKind, status, refusalClass, authChallenge, retryAfterSeconds, rejectionData };
                // Throw an error.
                throw new Error(`Navigation failed: ${navResult.error}${refusalClass ? ` (${refusalClass})` : ''}`);
            }
        }
        // If the browser and page creation and navigation threw an error:
        catch (error) {
            signal?.removeEventListener('abort', onAbort);
            // Close any browser resources created by this launch.
            await cleanupResources();
            // Return the error with any structured facts about it.
            return {
                success: false,
                error: error.message,
                ...failure,
                failureKind: failure.failureKind ?? 'other'
            };
        }
        if (signal?.aborted) {
            await cleanupResources();
            signal.removeEventListener('abort', onAbort);
            return {
                success: false,
                error: 'Aborted'
            };
        }
        signal?.removeEventListener('abort', onAbort);
    }
    // Otherwise, i.e. if the specified browser or device type or URL is invalid:
    else {
        // Return this.
        return {
            success: false,
            error: 'Invalid browser, device type, or URL'
        };
    }
    // If the browser and page creation and navigation succeeded, return the page.
    return {
        success: true,
        page
    };
};
// The function, if any, to which a launch reports the time it loses to failed attempts and the waits before retries, so that the time limit of a test act can be extended by that time (#253).
let retryTimeListener = null;
// Sets or (with null) clears the function to which launches report their lost time.
const setRetryTimeListener = (listener) => {
    retryTimeListener = listener;
};
exports.setRetryTimeListener = setRetryTimeListener;
// Reports lost time to the listener, if any, as soon as it is lost, so that a time limit is extended before it expires. A listener error is ignored, because it must not affect the launch.
const reportRetryTime = (ms) => {
    if (retryTimeListener && ms > 0) {
        try {
            retryTimeListener(ms);
        }
        catch {
            // A listener error is not the launch's concern.
        }
    }
};
// The load state relaxations of attempts, from strictest to loosest.
const relaxations = ['no', 'partly', 'fully'];
// Returns whether a failed attempt was a Cloudflare refusal, which neither a retry in the same browser type nor waiting has been seen to change (#252).
const isCloudflareRefusal = (result) => ['cloudflareChallenge', 'cloudflareBlock'].includes(result?.refusalClass ?? '');
// Returns whether a failed attempt failed in a way that no retry or other browser type can change: a host that cannot be resolved, a request for authentication, or a page that does not exist or is legally unavailable.
const isBrowserIndependent = (result) => result.failureKind === 'unresolvableHost'
    || (result.failureKind === 'status' && ([404, 410, 451].includes(result.status) || (result.status === 401 && Boolean(result.authChallenge))));
// Records the structured facts about a failed launch on the test act it serves, if any, so that a consumer of the report need not read its error message (#252).
const recordLaunchFailure = (report, actIndex, launchFailure) => {
    const act = actIndex === null ? undefined : report.acts?.[actIndex];
    if (act?.type === 'test') {
        act.data ??= {};
        if (typeof act.data === 'object') {
            act.data.launchFailure = Object.fromEntries(Object.entries(launchFailure).filter(([, value]) => value !== undefined));
        }
    }
};
// Manages browser launching and navigating and returns a page.
const launch = async (opts = {}) => {
    // Makes an attempt and, if it fails, reports its duration as lost time.
    const launchOnceTimed = async (onceOpts) => {
        const attemptStart = Date.now();
        const result = await launchOnce(onceOpts);
        if (!result.success) {
            reportRetryTime(Date.now() - attemptStart);
        }
        return result;
    };
    let { tempBrowserID = '', tempURL = '' } = opts;
    const { report = {}, actIndex = 0, headEmulation = 'high', xPathNeed = 'script', needsAccessibleName = false, retries = 2, signal, 
    // Extra Playwright context options, passed through to launchOnce.
    contextOverrides = {}, 
    // Whether a test-act launch replays the active checkpoint's acts (launches for
    // interaction acts and for the catalog pass do not).
    replay = actIndex !== null, beforeReplay, 
    // Whether a failure of this launch is recorded on the act and, if so configured,
    // the job (addError), and the browser-type fallback may change the job browser.
    // False for a launch that a concurrent rule makes for its own visit: its failure
    // belongs to the rule, not to the act or the job.
    reportFailure = true, 
    // Whether this launch owns a browser and must not use or replace the job's shared browser.
    independentBrowser = false } = opts;
    // Get whether the launch is for a test act with its own browser type.
    const launchAct = actIndex === null ? null : report.acts?.[actIndex];
    const actOverridesBrowser = launchAct?.type === 'test' && Boolean(launchAct.launch?.browserID);
    // If the launch is for a test act at a later checkpoint, navigate to that checkpoint's
    // origin: its URL if navigation reached it, else the URL its replayed acts start from.
    const checkpoint = report.checkpoints?.[report.activeCheckpoint];
    if (replay && checkpoint && report.activeCheckpoint > 0) {
        tempURL = checkpoint.kind === 'navigation' ? checkpoint.url : checkpoint.launchURL;
    }
    // If the report is valid:
    const jobValidation = (0, job_1.isValidJob)(report);
    if (jobValidation.isValid) {
        const navigation = (0, config_1.getNavigation)(report);
        const { jobData } = report;
        // If the job has stopped launching because the target is blocked (#252):
        if (jobData?.blocked) {
            const { refusalClass, afterAct } = jobData.blocked;
            const message = `Launch skipped: the target refused every browser type (${refusalClass}) in consecutive acts through act ${afterAct}`;
            // If the launch serves the act, report this; otherwise only log it.
            if (reportFailure) {
                (0, error_1.addError)(true, actIndex === null ? true : abortAssertively, report, actIndex, message);
                recordLaunchFailure(report, actIndex, {
                    failureKind: 'blocked', refusalClass, browserIDs: [], attempts: 0
                });
            }
            else {
                console.log(`ERROR: ${message}`);
            }
            return null;
        }
        // The browser types to try in turn: the specified one, followed, if a browser type was specified, retries are allowed, and the job or the deployment does not keep the browser type (navigation.rotateBrowsers or NAV_ROTATE_BROWSERS false), by the others.
        const browserIDs = tempBrowserID && retries && navigation.rotateBrowsers
            ? [tempBrowserID, ...['chromium', 'webkit', 'firefox'].filter(id => id !== tempBrowserID)]
            : [tempBrowserID];
        // The relaxation with which the first attempt starts: none, unless the job carries a looser one from an earlier launch (#252).
        const startRelax = navigation.carryRelaxedWait && jobData?.relaxWait ? jobData.relaxWait : 'no';
        const triedBrowserIDs = [];
        const failures = [];
        let attemptCount = 0;
        let hadTimeout = false;
        let stopReason = '';
        let lastResult = { success: false, error: 'no attempt' };
        // For each browser type to try:
        browserLoop: for (const [browserIndex, browserID] of browserIDs.entries()) {
            // If it is not the first, change to it.
            if (browserIndex) {
                // Unless the browser type is a test act's own, which applies only to that act, change the job browser type too.
                if (reportFailure && !actOverridesBrowser) {
                    console.log(`NOTICE: Changing job browser type to ${browserID}`);
                    report.browserID = browserID;
                }
                else if (actOverridesBrowser) {
                    console.log(`NOTICE: Changing browser type of act ${actIndex} to ${browserID}`);
                }
                else {
                    console.log(`NOTICE: Changing browser type to ${browserID}`);
                }
            }
            tempBrowserID = browserID;
            triedBrowserIDs.push(browserID);
            // The first browser type gets the first attempt and the retries; each other one gets as many attempts as there are retries.
            const attemptLimit = browserIndex ? retries : retries + 1;
            for (let attemptIndex = 0; attemptIndex < attemptLimit; attemptIndex++) {
                const previous = failures[failures.length - 1];
                // Unless this is the first attempt or follows a Cloudflare refusal, which waiting does not change, wait before it.
                if (attemptCount && !isCloudflareRefusal(previous)) {
                    // Wait 1 second, or any shorter time a rate-limiting server asked for.
                    let waitSeconds = 1;
                    const { retryAfterSeconds } = previous;
                    if (retryAfterSeconds !== undefined && retryAfterSeconds >= 0 && retryAfterSeconds < 10) {
                        waitSeconds = retryAfterSeconds;
                    }
                    console.log(`WARNING: Waiting ${waitSeconds} sec. before retrying (retries left: ${attemptLimit - attemptIndex})`);
                    // Report the wait as lost time, and wait as specified.
                    reportRetryTime(1000 * waitSeconds);
                    await (0, exports.wait)(1000 * waitSeconds, signal);
                }
                if (signal?.aborted) {
                    return null;
                }
                // Relax the load state: not at all on the first attempt, partly on a later one, and fully on the last one in a browser type, but never less than the starting relaxation.
                const stepRelax = !attemptCount
                    ? 'no'
                    : (attemptIndex === attemptLimit - 1 ? 'fully' : 'partly');
                const relaxWait = relaxations[Math.max(relaxations.indexOf(stepRelax), relaxations.indexOf(startRelax))];
                // Try to launch a browser and navigate to the specified URL.
                lastResult = await launchOnceTimed({
                    relaxWait,
                    priorTries: attemptCount > 0,
                    report,
                    actIndex,
                    tempBrowserID,
                    tempURL,
                    headEmulation,
                    xPathNeed,
                    needsAccessibleName,
                    contextOverrides,
                    replay,
                    beforeReplay,
                    independentBrowser,
                    signal
                });
                attemptCount++;
                if (signal?.aborted) {
                    await (0, exports.browserClose)(lastResult.page);
                    return null;
                }
                // If the launch and navigation succeeded:
                if (lastResult.success) {
                    if (jobData) {
                        // If it succeeded only with a looser load state after a timeout, record the looser state for the job's later launches (#252).
                        if (hadTimeout
                            && relaxations.indexOf(relaxWait) > relaxations.indexOf(jobData.relaxWait ?? 'no')) {
                            jobData.relaxWait = relaxWait;
                        }
                        // A launch serving the act ends any run of acts with blocked launches.
                        if (reportFailure) {
                            delete jobData.refusalStreak;
                        }
                    }
                    // Return the page.
                    return lastResult.page;
                }
                // Otherwise, i.e. if the launch or navigation failed, report this.
                failures.push(lastResult);
                if (lastResult.failureKind === 'timeout') {
                    hadTimeout = true;
                }
                console.log(`WARNING: ${attemptCount === 1 ? 'First attempt' : 'Retry'} failed (${lastResult.error})`);
                // If the failure is a checkpoint replay failure, which is deterministic, stop.
                if (lastResult.failureKind === 'replay') {
                    stopReason = 'the checkpoint replay failed';
                    break browserLoop;
                }
                // If the job or the deployment so requires (navigation.failFast4xx or NAV_FAIL_FAST_4XX) and no retry or other browser type can change the failure, stop.
                if (navigation.failFast4xx && isBrowserIndependent(lastResult)) {
                    stopReason = 'no retry or other browser type can change the failure';
                    break browserLoop;
                }
                // If the failure is a Cloudflare refusal, which no retry in the same browser type has been seen to change, go on to the next browser type, if any (#252).
                if (isCloudflareRefusal(lastResult)) {
                    break;
                }
            }
        }
        // Describe the failure.
        const browserNames = triedBrowserIDs.map(id => id || report.browserID).join(', ');
        const attemptsText = `${attemptCount} attempt${attemptCount === 1 ? '' : 's'} in ${browserNames}`;
        const message = stopReason
            ? `Launch or navigation failed; stopped after ${attemptsText}, because ${stopReason} (${lastResult.error})`
            : `Launch or navigation failed; ${attemptsText} exhausted (${lastResult.error})`;
        // If the launch serves the act:
        if (reportFailure) {
            // Report the failure and, if so configured, that the job was aborted.
            (0, error_1.addError)(true, actIndex === null ? true : abortAssertively, report, actIndex, message);
            const lastRejection = [...failures].reverse().find(failure => failure.rejectionData);
            recordLaunchFailure(report, actIndex, {
                failureKind: lastResult.failureKind,
                status: lastResult.status,
                refusalClass: lastResult.refusalClass,
                browserIDs: triedBrowserIDs.map(id => id || report.browserID),
                attempts: attemptCount,
                rejectionData: lastRejection?.rejectionData
            });
            // If the launch serves an act and the job is recording runs of blocked acts (#252):
            if (actIndex !== null && jobData) {
                const refusalClasses = new Set(failures.map(failure => failure.refusalClass));
                const [onlyClass] = refusalClasses;
                // If every browser type was tried and every attempt got the same Cloudflare refusal:
                if (triedBrowserIDs.length === 3
                    && refusalClasses.size === 1
                    && (onlyClass === 'cloudflareChallenge' || onlyClass === 'cloudflareBlock')) {
                    // Add the act to the run of blocked acts, starting a run if this class is new.
                    const streak = jobData.refusalStreak?.refusalClass === onlyClass
                        ? jobData.refusalStreak
                        : { refusalClass: onlyClass, actIndexes: [] };
                    if (!streak.actIndexes.includes(actIndex)) {
                        streak.actIndexes.push(actIndex);
                    }
                    jobData.refusalStreak = streak;
                    // If the run is long enough to stop launching (navigation.skipAfterBlockedActs or NAV_SKIP_AFTER_BLOCKED_ACTS), stop it.
                    const { skipAfterBlockedActs } = navigation;
                    if (skipAfterBlockedActs && streak.actIndexes.length >= skipAfterBlockedActs) {
                        jobData.blocked = { refusalClass: onlyClass, afterAct: actIndex };
                        console.log(`NOTICE: The target refused every browser type (${onlyClass}) in acts ${streak.actIndexes.join(', ')}, so the job's later launches are skipped`);
                    }
                }
                // Otherwise, the run of blocked acts, if any, ends.
                else {
                    delete jobData.refusalStreak;
                }
            }
        }
        // Otherwise, only log it, so the caller can attribute the failure.
        else {
            console.log(`ERROR: ${message}`);
        }
        // Return a failure.
        return null;
    }
    // Otherwise, i.e. if the report is invalid:
    else {
        const message = `ERROR: Job invalid (${jobValidation.error})`;
        // If the launch serves the act, report this and that the job was aborted;
        // otherwise only log it, so the caller can attribute the failure.
        if (reportFailure) {
            (0, error_1.addError)(true, true, report, actIndex, message);
        }
        else {
            console.log(message);
        }
        // Return a failure.
        return null;
    }
};
exports.launch = launch;
