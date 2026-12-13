"use strict";
/*
  © 2026 Jeff Witt.
  © 2025–2026 Jonathan Robert Pool.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.getProxyLaunchOptions = exports.qualWebDefaults = exports.ruleLaunchRetries = exports.getScroll = exports.getScannerId = exports.getNavigation = exports.waitStates = exports.envFlag = exports.launchRetryAllowance = exports.applyMultiplier = void 0;
// Amount to multiply by specified time limits (normally 1) to adapt to network/site speed.
const timeoutMultiplier = Number.parseFloat(process.env.TIMEOUT_MULTIPLIER) || 1;
// Multiplies a time limit by the configured amount.
const applyMultiplier = (baseTimeout) => Math.round(baseTimeout * timeoutMultiplier);
exports.applyMultiplier = applyMultiplier;
// The most by which the time limit of a test act is extended for the time its launches lose to failed attempts and the waits before retries, as a multiple of the limit (LAUNCH_RETRY_ALLOWANCE; default 1, so a limit can at most double; 0 turns the extension off) (#253).
const retryAllowance = Number.parseFloat(process.env.LAUNCH_RETRY_ALLOWANCE);
exports.launchRetryAllowance = Number.isFinite(retryAllowance) && retryAllowance >= 0 ? retryAllowance : 1;
// Returns whether an environment variable is set to a true value (true, 1, yes, on) or a false
// one (false, 0, no, off), or the default if it is unset or set to anything else. A mistyped
// value therefore leaves a flag at its default instead of turning a default-true flag off.
const envFlag = (name, defaultValue = false) => {
    const value = (process.env[name] || '').trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(value)) {
        return true;
    }
    if (['false', '0', 'no', 'off'].includes(value)) {
        return false;
    }
    return defaultValue;
};
exports.envFlag = envFlag;
/*
  Deployment options. Each is a job property when a job sets it, else an environment
  variable, else the historical default, so an operator can set a fleet-wide policy and a job
  can override it. See README.md (Jobs) and env.example.
*/
// Load states a navigation can wait for, from strictest to loosest.
exports.waitStates = ['networkidle', 'load', 'domcontentloaded'];
// Defaults for navigation: the load state to wait for (NAV_WAIT_UNTIL; networkidle, the
// historical default, never arrives on pages whose network never quiets, so a deployment may
// prefer load), the time limit in ms (NAV_TIMEOUT), whether a 4xx response ends launch
// retries at once (NAV_FAIL_FAST_4XX; despite its name, it applies only to failures that no retry or other browser type can change: a host that cannot be resolved, 401 with an authentication request, 404, 410, and 451; a 403 is left to the refusal classes of launch, because some refusals change, #252), and whether a launch whose retries are exhausted
// moves on to the other browser types (NAV_ROTATE_BROWSERS; true, the historical default,
// gets a result from whichever browser can; false keeps the browser type that was specified,
// for a caller that chose it on purpose or rotates browsers itself), after how many consecutive acts whose launches every browser type tried and Cloudflare refused in the same way the job stops launching (NAV_SKIP_AFTER_BLOCKED_ACTS; 0, the historical behavior, never), and whether, once a launch succeeds only with a looser load state after a timeout, the job's later launches start with that state (NAV_CARRY_RELAXED_WAIT; false, the historical behavior) (#252).
const navTimeout = Number.parseInt(process.env.NAV_TIMEOUT);
const skipAfterBlockedActs = Number.parseInt(process.env.NAV_SKIP_AFTER_BLOCKED_ACTS);
const navigationDefaults = {
    waitUntil: exports.waitStates.includes(process.env.NAV_WAIT_UNTIL) ? process.env.NAV_WAIT_UNTIL : 'networkidle',
    timeout: navTimeout > 0 ? navTimeout : 10000,
    failFast4xx: (0, exports.envFlag)('NAV_FAIL_FAST_4XX'),
    rotateBrowsers: (0, exports.envFlag)('NAV_ROTATE_BROWSERS', true),
    skipAfterBlockedActs: skipAfterBlockedActs > 0 ? skipAfterBlockedActs : 0,
    carryRelaxedWait: (0, exports.envFlag)('NAV_CARRY_RELAXED_WAIT')
};
// Returns the navigation options of a job: its navigation property over the defaults.
const getNavigation = (report) => {
    const own = report && report.navigation && typeof report.navigation === 'object'
        ? report.navigation
        : {};
    return {
        waitUntil: exports.waitStates.includes(own.waitUntil) ? own.waitUntil : navigationDefaults.waitUntil,
        timeout: Number.isInteger(own.timeout) && own.timeout > 0 ? own.timeout : navigationDefaults.timeout,
        failFast4xx: typeof own.failFast4xx === 'boolean' ? own.failFast4xx : navigationDefaults.failFast4xx,
        rotateBrowsers: typeof own.rotateBrowsers === 'boolean'
            ? own.rotateBrowsers
            : navigationDefaults.rotateBrowsers,
        skipAfterBlockedActs: Number.isInteger(own.skipAfterBlockedActs) && own.skipAfterBlockedActs >= 0
            ? own.skipAfterBlockedActs
            : navigationDefaults.skipAfterBlockedActs,
        carryRelaxedWait: typeof own.carryRelaxedWait === 'boolean'
            ? own.carryRelaxedWait
            : navigationDefaults.carryRelaxedWait
    };
};
exports.getNavigation = getNavigation;
// The scanner identity sent as the X-YRA-Scanner request header, so that web application
// firewalls can recognize the scanner by a stable value (unlike the emulated User-Agent):
// the job's scannerId, else SCANNER_ID, else none. It is sent to the site being tested only
// (see identifyScanner in launch.js).
const getScannerId = (report) => (report && report.scannerId) || process.env.SCANNER_ID || '';
exports.getScannerId = getScannerId;
// Whether to scroll the full height of a page after navigation, before cataloguing, imaging,
// and each tool, so that lazily loaded content is present: the job's scroll property, else
// PRESCAN_SCROLL, else false (the as-loaded page, comparable with the WebAIM Million).
const getScroll = (report) => (report && typeof report.scroll === 'boolean' ? report.scroll : (0, exports.envFlag)('PRESCAN_SCROLL'));
exports.getScroll = getScroll;
// Launch retries per rule of the testaro tool, which relaunches the browser per contaminating
// rule: TESTARO_RULE_RETRIES, else 2. Non-Chromium browsers navigate flakily on relaunch, so
// a deployment testing them may raise this.
const ruleRetries = Number.parseInt(process.env.TESTARO_RULE_RETRIES);
exports.ruleLaunchRetries = ruleRetries >= 0 ? ruleRetries : 2;
// Defaults for the qualWeb tool's browser: stealth evasions (QUALWEB_STEALTH) and ad and
// tracker blocking (QUALWEB_ADBLOCK), both on by default as the tool was designed.
exports.qualWebDefaults = {
    stealth: (0, exports.envFlag)('QUALWEB_STEALTH', true),
    adBlock: (0, exports.envFlag)('QUALWEB_ADBLOCK', true)
};
// Returns the launch options that route a browser of the specified type through the outbound
// proxy (TESTARO_PROXY: an http, https, or socks5 URL, with any credentials), so that tested
// sites see the proxy's address rather than the host's; or {} if none is configured. Applies
// to every browser Testaro launches, including the qualWeb tool's. A malformed value throws
// instead of falling back to a direct connection that would expose the host's address. The
// browser's WebRTC traffic is confined to the proxy where the browser permits (Chromium and
// Firefox; WebKit has no such launch option), since WebRTC UDP bypasses an HTTP proxy.
const getProxyLaunchOptions = (browserID) => {
    const value = (process.env.TESTARO_PROXY || '').trim();
    if (!value) {
        return {};
    }
    let url;
    try {
        url = new URL(value);
    }
    // The value is not quoted in errors, because it may contain credentials.
    catch {
        throw new Error('TESTARO_PROXY is not a URL');
    }
    if (!['http:', 'https:', 'socks5:'].includes(url.protocol) || !url.hostname) {
        throw new Error('TESTARO_PROXY is not an http, https, or socks5 URL with a host');
    }
    const proxy = { server: `${url.protocol}//${url.host}` };
    if (url.username) {
        proxy.username = decodeURIComponent(url.username);
        proxy.password = decodeURIComponent(url.password);
    }
    if (browserID === 'chromium') {
        return { proxy, args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'] };
    }
    if (browserID === 'firefox') {
        return { proxy, firefoxUserPrefs: { 'media.peerconnection.ice.proxy_only': true } };
    }
    return { proxy };
};
exports.getProxyLaunchOptions = getProxyLaunchOptions;
