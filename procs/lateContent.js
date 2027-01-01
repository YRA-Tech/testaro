"use strict";
/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.awaitLateContent = exports.getLateContentWaitMs = exports.watchLateContent = void 0;
// CONSTANTS
// Milliseconds from the end of one count of a page to the next, in the visit for the catalog and in the others.
const sampleMs = 250;
const awaitSampleMs = 100;
// Milliseconds to watch a page at least, even if its load event is already long past (a scroll of a tall page takes seconds, and can itself make the page get content).
const minWatchMs = 1000;
// Milliseconds without new content after which a watch can end.
const quietMs = 500;
// Milliseconds by which a watch can be extended while content is still arriving.
const maxExtraMs = 3000;
// Milliseconds that other visits wait at most beyond the age at which the content was complete, because no two visits are equally fast.
const marginMs = 500;
// Milliseconds beyond its time limit after which a watch is abandoned, because scripts of the page are blocking it.
const blockedMs = 2000;
// FUNCTIONS
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
// Counts the visible elements of the page again and again, until it has the awaited kinds or, if there are none, until it is old enough and is getting no more content. Returns the last counts and when, in milliseconds since the load event, the page first had as much (null if it did at the first count). Runs inside the page, so it must be closure-free.
const watchPage = async ({ untilMs, awaitedKinds, waitMs, sampleMs, minWatchMs, quietMs, maxExtraMs }) => {
    // The age is counted from the load event or, if the page has had none, from when its DOM was ready.
    const [entry] = performance.getEntriesByType('navigation');
    const loadTime = entry?.loadEventStart || entry?.domContentLoadedEventStart || 0;
    // Counts the visible elements, including those in open shadow roots, by kind.
    const countKinds = () => {
        const kinds = Object.create(null);
        const countIn = (root) => {
            root.querySelectorAll('*').forEach(element => {
                // A page can break the methods of an element (a form with a field named getAttributeNames); such an element is not counted.
                try {
                    if (element.shadowRoot) {
                        countIn(element.shadowRoot);
                    }
                    const { width, height } = element.getBoundingClientRect();
                    // Elements of 1 pixel are for tracking or are hidden from view.
                    if (width > 1
                        && height > 1
                        && element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
                        const hasText = Array.from(element.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
                        const kind = [
                            element.tagName,
                            hasText ? '+' : '-',
                            ...element.getAttributeNames()
                                .filter(name => name !== 'class' && name !== 'style' && !name.startsWith('data-'))
                                .sort()
                        ].join(' ');
                        kinds[kind] = (kinds[kind] ?? 0) + 1;
                    }
                }
                catch { }
            });
        };
        countIn(document);
        return kinds;
    };
    // Returns whether counts are, for every kind, at least as great as others.
    const includes = (kinds, others) => Object.entries(others)
        .every(([kind, count]) => (kinds[kind] ?? 0) >= count);
    const startTime = performance.now();
    const samples = [];
    while (true) {
        const time = performance.now();
        const kinds = countKinds();
        samples.push({ time, kinds });
        const msOver = time - loadTime - untilMs;
        // If specific kinds are awaited, stop if the page has them, is too old, or has been waited for too long.
        if (awaitedKinds) {
            if (msOver >= 0 || time - startTime >= waitMs || includes(kinds, awaitedKinds)) {
                break;
            }
        }
        // Otherwise, stop if the page is old enough, has been watched long enough, and is getting no more content, or regardless at the limit.
        else {
            const msOverBoth = Math.min(msOver, time - startTime - minWatchMs);
            const quietSample = samples.findLast(sample => time - sample.time >= quietMs);
            if (msOverBoth >= 0 && quietSample && includes(quietSample.kinds, kinds)
                || msOverBoth >= maxExtraMs) {
                break;
            }
        }
        // Wait, and longer if the page is so large that counting takes long, so that the watch leaves the page most of the time.
        const countMs = performance.now() - time;
        await new Promise(resolve => setTimeout(resolve, Math.max(sampleMs, 4 * countMs)));
    }
    // Find the first time at which the page had everything that it has now.
    const { kinds } = samples[samples.length - 1];
    const readyIndex = samples.findIndex(sample => includes(sample.kinds, kinds));
    return { kinds, readyMs: readyIndex ? Math.ceil(samples[readyIndex].time - loadTime) : null };
};
// Watches a page until it is watchMs old, or somewhat longer if content is still arriving then, and returns what it had then and when it first did. Returns null if that cannot be found out. Never throws.
const watchLateContent = async (page, watchMs) => {
    const startTime = Date.now();
    const getMsLeft = () => watchMs + minWatchMs + maxExtraMs + blockedMs - (Date.now() - startTime);
    while (getMsLeft() > 0 && !page.isClosed()) {
        try {
            const watch = await Promise.race([
                page.evaluate(watchPage, {
                    untilMs: watchMs,
                    awaitedKinds: null,
                    waitMs: 0,
                    sampleMs,
                    minWatchMs,
                    quietMs,
                    maxExtraMs
                }),
                sleep(getMsLeft()).then(() => null)
            ]);
            if (!watch) {
                return null;
            }
            // The page can have replaced the functions that the watch uses, so its answer is not trusted.
            const readyMs = Number.isFinite(watch.readyMs) && watch.readyMs > 0 ? watch.readyMs : null;
            return { lateContent: { readyMs, watchedMs: Date.now() - startTime }, kinds: watch.kinds };
        }
        // If the page was replaced meanwhile (a navigation), watch the new one.
        catch (error) {
            await sleep(Math.min(100, getMsLeft()));
        }
    }
    return null;
};
exports.watchLateContent = watchLateContent;
// Returns the milliseconds that a visit to a page waits at most for its late content. This is not more than the watch took, which was timed outside the page and is limited: readyMs comes from the page, which could otherwise make the waits, and the time limits that are extended by them, as long as it likes.
const getLateContentWaitMs = (lateContent) => lateContent?.readyMs ? Math.min(lateContent.readyMs, lateContent.watchedMs) + marginMs : 0;
exports.getLateContentWaitMs = getLateContentWaitMs;
// If content came late in the visit for the catalog, waits until the page has as much, or until it is somewhat older than it was then. Never throws.
const awaitLateContent = async (page, lateContent, kinds) => {
    const waitMs = (0, exports.getLateContentWaitMs)(lateContent);
    if (waitMs) {
        // A launch can wait for less than the load event, from which the age is counted.
        await page.waitForLoadState('load', { timeout: waitMs }).catch(() => { });
        await Promise.race([
            page.evaluate(watchPage, {
                untilMs: lateContent.readyMs + marginMs,
                awaitedKinds: kinds ?? {},
                waitMs,
                sampleMs: awaitSampleMs,
                minWatchMs,
                quietMs,
                maxExtraMs
            }).catch(() => { }),
            sleep(waitMs + blockedMs)
        ]);
    }
};
exports.awaitLateContent = awaitLateContent;
