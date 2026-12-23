"use strict";
/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.defineGetXPath = exports.getXPathSource = void 0;
/*
  xPathScript
  The in-page script that defines window.getXPath, window.getComposedElements and
  window.getElementBySelectors, shared by the launcher (which adds it as an init script to every
  page it creates) and the checkpoint cataloguer (which defines it on a live page that was
  launched without it). Compiled to xPathScript.js by tsc (issue #73); edit this file, not the
  emitted one.

  The XPath of an element in an open shadow root is a composed path: the XPath of the shadow
  host, the step #shadow-root, and the steps from the shadow root to the element, such as
  /html/body/main[1]/x-card[2]/#shadow-root/div[1]/a[1]. It is not a valid XPath, because XPath
  cannot enter a shadow root; the step is written so that it cannot be a tag name. The same step
  is shadowRootStep in xPath.ts (this script runs in the page and cannot import it).

  A tool that reports an element in an open shadow root by selector gives a chain of selectors,
  one for each shadow host and one for the element, because document.querySelector cannot enter
  a shadow root. window.getElementBySelectors follows such a chain (issue #277).
*/
// FUNCTIONS
/*
  Defines window.getXPath, window.getComposedElements and window.getElementBySelectors in the
  page. Runs inside the page, so it must be closure-free. Its source text, as tsc emits it, is
  what the page runs: type it only with what tsc erases (contextual types, annotations and
  casts), never with anything that leaves code behind.
*/
const installGetXPath = () => {
    window.getXPath = element => {
        if (!element || element.nodeType !== Node.ELEMENT_NODE) {
            return '';
        }
        const segments = [];
        // As long as the current node is an element:
        while (element && element.nodeType === Node.ELEMENT_NODE) {
            const tag = element.tagName.toLowerCase();
            // If it is the html element:
            if (element === document.documentElement) {
                // Prepend it to the segment array
                segments.unshift('html');
                // Stop traversing.
                break;
            }
            // Otherwise, get its parent node.
            const parent = element.parentNode;
            // Get the shadow host, if the parent node is a shadow root.
            const host = parent && parent.nodeType === Node.DOCUMENT_FRAGMENT_NODE
                ? parent.host
                : null;
            // If (abnormally) the parent node is neither an element nor a shadow root:
            if (!parent || (parent.nodeType !== Node.ELEMENT_NODE && !host)) {
                // Prepend the element (not the parent) to the segment array.
                segments.unshift(tag);
                // Stop traversing, leaving the segment array partial.
                break;
            }
            // Get the subscript of the element if it is not the body element.
            const cohort = Array
                .from(parent.childNodes)
                .filter(childNode => childNode.nodeType === Node.ELEMENT_NODE
                && childNode.tagName === element.tagName);
            const subscript = tag === 'body' ? '' : `[${cohort.indexOf(element) + 1}]`;
            // Prepend the element identifier to the segment array.
            segments.unshift(`${tag}${subscript}`);
            // If the parent node is a shadow root:
            if (host) {
                // Prepend the step that stands for the shadow root.
                segments.unshift('#shadow-root');
            }
            // Continue the traversal with the shadow host or the parent of the current element.
            element = host || parent;
        }
        // Return the XPath.
        return `/${segments.join('/')}`;
    };
    // Returns the elements of the document and of the open shadow roots in it, in tree order: a shadow host, then the elements of its shadow root, then its own descendants. document.querySelectorAll('*') does not enter a shadow root.
    window.getComposedElements = () => {
        const elements = [];
        const addElements = (root) => {
            root.querySelectorAll('*').forEach(element => {
                elements.push(element);
                if (element.shadowRoot) {
                    addElements(element.shadowRoot);
                }
            });
        };
        addElements(document);
        return elements;
    };
    // Returns the element that a chain of selectors names, or null if there is none. The first selector is resolved in the document and each later one in the open shadow root of the element before it, so the chain of an element that is not in a shadow root is its one selector. A selector that is empty or not valid names no element.
    window.getElementBySelectors = selectors => {
        let scope = document;
        let element = null;
        for (const selector of selectors) {
            // If the element before this selector has no open shadow root or the selector is empty:
            if (!scope || !selector) {
                return null;
            }
            try {
                element = scope.querySelector(selector);
            }
            catch (error) {
                return null;
            }
            if (!element) {
                return null;
            }
            scope = element.shadowRoot;
        }
        return element;
    };
};
// The script as source text, for addInitScript and evaluate.
exports.getXPathSource = `(${installGetXPath.toString()})();`;
// Defines window.getXPath, window.getComposedElements and window.getElementBySelectors on a live page if they are not already defined.
const defineGetXPath = async (page) => {
    const isDefined = await page.evaluate(() => typeof window.getXPath === 'function'
        && typeof window.getComposedElements === 'function'
        && typeof window.getElementBySelectors === 'function');
    if (!isDefined) {
        await page.evaluate(exports.getXPathSource);
    }
};
exports.defineGetXPath = defineGetXPath;
