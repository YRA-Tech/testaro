"use strict";
/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.settle = exports.trackRequests = exports.unsettledLimitMs = exports.settleLimitMs = void 0;
// CONSTANTS
// Milliseconds to wait at most for a page to settle.
exports.settleLimitMs = 5000;
// Milliseconds to wait at most, when a replay reaches a page that did not settle when its checkpoint was created, and so is not expected to.
exports.unsettledLimitMs = 1000;
// Milliseconds without a change after which a page has settled.
const quietMs = 500;
// Milliseconds between checks for requests.
const pollMs = 100;
// Types of requests whose responses can change the content of a page. (The others either end with no such change or, as event streams and sockets, do not end.)
const contentTypes = ['document', 'fetch', 'script', 'stylesheet', 'xhr'];
// The requests for content that are under way, by page.
const openRequests = new WeakMap();
// FUNCTIONS
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
// Starts to record which requests for content of a new page are under way. (Page.requests cannot tell this later: it describes a request that ended before the first call as if it had not ended.)
const trackRequests = (page) => {
    const requests = new Set();
    openRequests.set(page, requests);
    page.on('request', request => {
        if (contentTypes.includes(request.resourceType())) {
            requests.add(request);
        }
    });
    page.on('requestfinished', request => requests.delete(request));
    page.on('requestfailed', request => requests.delete(request));
};
exports.trackRequests = trackRequests;
// Returns whether a request for content of a page is under way.
const isRequesting = (page) => Boolean(openRequests.get(page)?.size);
// Waits until the content of the page has not changed for a while. Returns whether that happened within the time limit. Runs inside the page, so it must be closure-free.
const awaitQuiet = ({ limitMs, quietMs }) => new Promise(resolve => {
    const startTime = performance.now();
    let lastChange = startTime;
    // Get the document and its open shadow roots, because neither observation nor getAnimations includes the latter.
    const roots = [];
    const addRoots = (root) => {
        roots.push(root);
        root.querySelectorAll('*').forEach(element => {
            if (element.shadowRoot) {
                addRoots(element.shadowRoot);
            }
        });
    };
    addRoots(document);
    const observer = new MutationObserver(() => {
        lastChange = performance.now();
    });
    roots.forEach(root => {
        observer.observe(root, { attributes: true, characterData: true, childList: true, subtree: true });
    });
    const check = () => {
        const now = performance.now();
        const msLeft = limitMs - (now - startTime);
        // If an animation or transition is running that will end within the time limit, the page is changing.
        const isMoving = roots.some(root => root.getAnimations().some(animation => {
            if (animation.playState !== 'running' || !animation.effect) {
                return false;
            }
            const endTime = Number(animation.effect.getComputedTiming().endTime);
            const animationMsLeft = (endTime - Number(animation.currentTime)) / animation.playbackRate;
            return animationMsLeft > 0 && animationMsLeft <= msLeft;
        }));
        if (isMoving) {
            lastChange = now;
        }
        const isQuiet = now - lastChange >= quietMs;
        if (isQuiet || msLeft <= 0) {
            observer.disconnect();
            resolve(isQuiet);
        }
        else {
            setTimeout(check, 50);
        }
    };
    check();
});
// Waits until a page has settled, or until the time limit. Never throws.
const settle = async (page, limitMs = exports.settleLimitMs) => {
    const startTime = Date.now();
    const getMsLeft = () => limitMs - (Date.now() - startTime);
    let settled = false;
    while (!settled && getMsLeft() > 0 && !page.isClosed()) {
        try {
            // If a request is under way, wait before checking again.
            if (isRequesting(page)) {
                await sleep(Math.min(pollMs, getMsLeft()));
            }
            // Otherwise, wait until the page is quiet, but not without end if its scripts block it.
            else {
                const msLeft = getMsLeft();
                const isQuiet = await Promise.race([
                    page.evaluate(awaitQuiet, { limitMs: msLeft, quietMs }),
                    sleep(msLeft + 1000).then(() => false)
                ]);
                // It has settled if nothing was requested meanwhile.
                settled = isQuiet && !isRequesting(page);
            }
        }
        // If the page was replaced meanwhile (a navigation), check the new one.
        catch (error) {
            await sleep(Math.min(pollMs, getMsLeft()));
        }
    }
    return { settled, elapsedMs: Date.now() - startTime };
};
exports.settle = settle;
