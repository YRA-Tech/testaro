/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

// IMPORTS

import type {Page, Request} from 'playwright';

/*
  settle
  Waits until a page has stopped changing, so that a checkpoint records, and a tool tests, the state that an act leads to and not a state on the way to it. Playwright's load states do not tell this: once a page has been idle, waiting for it to be idle again returns at once, whatever an act has started since.

  A page has settled when, for a while, no request for content is under way, no node or attribute changes, and no animation runs that will end within the time limit. An endless animation, or one that outlasts the limit, does not count, because waiting for it is useless. A change that only a timer in the page will make, after a pause without any of these signs, cannot be foreseen; a pause (see the state act) is the way to wait for that.

  Compiled to settle.js by tsc (issue #73); edit this file, not the emitted one.
*/

// TYPES

// Whether a page settled within the time limit, and how long that took.
export interface Settlement {
  settled: boolean;
  elapsedMs: number;
}

// CONSTANTS

// Milliseconds to wait at most for a page to settle.
export const settleLimitMs = 5000;
// Milliseconds to wait at most, when a replay reaches a page that did not settle when its checkpoint was created, and so is not expected to.
export const unsettledLimitMs = 1000;
// Milliseconds without a change after which a page has settled.
const quietMs = 500;
// Milliseconds between checks for requests.
const pollMs = 100;
// Types of requests whose responses can change the content of a page. (The others either end with no such change or, as event streams and sockets, do not end.)
const contentTypes = ['document', 'fetch', 'script', 'stylesheet', 'xhr'];
// The requests for content that are under way, by page.
const openRequests = new WeakMap<Page, Set<Request>>();

// FUNCTIONS

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
// Starts to record which requests for content of a new page are under way. (Page.requests cannot tell this later: it describes a request that ended before the first call as if it had not ended.)
export const trackRequests = (page: Page): void => {
  const requests = new Set<Request>();
  openRequests.set(page, requests);
  page.on('request', request => {
    if (contentTypes.includes(request.resourceType())) {
      requests.add(request);
    }
  });
  page.on('requestfinished', request => requests.delete(request));
  page.on('requestfailed', request => requests.delete(request));
};
// Returns whether a request for content of a page is under way.
const isRequesting = (page: Page): boolean => Boolean(openRequests.get(page)?.size);
// Waits until the content of the page has not changed for a while. Returns whether that happened within the time limit. Runs inside the page, so it must be closure-free.
const awaitQuiet = (
  {limitMs, quietMs}: {limitMs: number; quietMs: number}
) => new Promise<boolean>(resolve => {
  const startTime = performance.now();
  let lastChange = startTime;
  // Get the document and its open shadow roots, because neither observation nor getAnimations includes the latter.
  const roots: (Document | ShadowRoot)[] = [];
  const addRoots = (root: Document | ShadowRoot) => {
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
    observer.observe(root, {attributes: true, characterData: true, childList: true, subtree: true});
  });
  const check = () => {
    const now = performance.now();
    const msLeft = limitMs - (now - startTime);
    // If an animation or transition is running that will end within the time limit, the page is changing.
    const isMoving = roots.some(root => root.getAnimations().some(animation => {
      if (animation.playState !== 'running' || ! animation.effect) {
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
export const settle = async (page: Page, limitMs = settleLimitMs): Promise<Settlement> => {
  const startTime = Date.now();
  const getMsLeft = () => limitMs - (Date.now() - startTime);
  let settled = false;
  while (! settled && getMsLeft() > 0 && ! page.isClosed()) {
    try {
      // If a request is under way, wait before checking again.
      if (isRequesting(page)) {
        await sleep(Math.min(pollMs, getMsLeft()));
      }
      // Otherwise, wait until the page is quiet, but not without end if its scripts block it.
      else {
        const msLeft = getMsLeft();
        const isQuiet = await Promise.race([
          page.evaluate(awaitQuiet, {limitMs: msLeft, quietMs}),
          sleep(msLeft + 1000).then(() => false)
        ]);
        // It has settled if nothing was requested meanwhile.
        settled = isQuiet && ! isRequesting(page);
      }
    }
    // If the page was replaced meanwhile (a navigation), check the new one.
    catch(error) {
      await sleep(Math.min(pollMs, getMsLeft()));
    }
  }
  return {settled, elapsedMs: Date.now() - startTime};
};
