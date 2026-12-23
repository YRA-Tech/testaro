"use strict";
/*
  © 2024 CVS Health and/or one of its affiliates. All rights reserved.
  © 2026 Jeff Witt.
  © 2026 Jonathan Robert Pool.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.getXPathCatalogIndex = exports.getAttributeXPath = exports.getNormalizedXPath = exports.shadowRootStep = void 0;
/*
  xPath
  Processes element XPaths. Compiled to xPath.js by tsc (issue #73); edit this
  file, not the emitted one.
*/
// CONSTANTS
// The step that stands for an open shadow root in the path of an element within it, as window.getXPath (xPathScript.ts) writes it: /html/body/main[1]/x-card[2]/#shadow-root/a[1]. It cannot be a tag name.
exports.shadowRootStep = '#shadow-root';
// FUNCTIONS
// Normalizes an XPath that a tool reports (alfa, aslint) to the form in which the catalog writes the XPath of an element (window.getXPath in xPathScript.ts): tag names in lower case, no subscript on html and body, a subscript on every other step. An XPath of a node that is not an element (a text node, a comment, an attribute) becomes the XPath of the element that the node belongs to. A step for a shadow root, which Alfa writes as shadow-root() in a composed path, becomes shadowRootStep, with no subscript.
const getNormalizedXPath = (xPath) => {
    if (xPath) {
        if (xPath === '/') {
            xPath = '/html';
        }
        xPath = xPath.replace(/^\.\/\//, '/');
        // Write each step for a shadow root as the catalog writes it.
        const segments = xPath
            .split('/')
            .map(segment => segment === 'shadow-root()' ? exports.shadowRootStep : segment);
        // If the final segment is an attribute (@alt) or a node test (text()[1], comment(), node()[2]) and so not an element (issue #245):
        if (/^@|^[\w-]+\(\)/.test(segments[segments.length - 1])) {
            // Remove it, so that the XPath is that of the element that the node belongs to.
            segments.pop();
        }
        // If the final segment is now a shadow root (the node was a child of the shadow root, or the shadow root itself):
        if (segments[segments.length - 1] === exports.shadowRootStep) {
            // Remove it, so that the XPath is that of the shadow host.
            segments.pop();
        }
        // Initialize an array of normalized segments.
        const normalizedSegments = [];
        // For each remaining segment of the XPath:
        segments.forEach(rawSegment => {
            // Write an svg step in the ASLint notation (*[name()='svg'], with or without a subscript) as a tag name, and write the tag name in lower case (Alfa preserves the case of SVG names such as foreignObject).
            const segment = rawSegment
                .replace(/^\*\[name\(\)='([^']+)'\]/, '$1')
                .replace(/^[^[]+/, tagName => tagName.toLowerCase());
            // If the segment is html[1] or body[1] (and not, e.g., tbody[1]):
            if (/^(?:html|body)\[1\]$/.test(segment)) {
                // Add it without its subscript to the array.
                normalizedSegments.push(segment.replace(/\[1\]$/, ''));
            }
            // Otherwise, if the segment is empty or html or body or a shadow root or ends with a subscript:
            else if (segment === ''
                || ['html', 'body', exports.shadowRootStep].includes(segment)
                || segment.endsWith(']')) {
                // Add it to the array.
                normalizedSegments.push(segment);
            }
            // Otherwise, i.e. if the segment is a tag name with no subscript:
            else {
                // Add it with a subscript 1 to the array.
                normalizedSegments.push(`${segment}[1]`);
            }
        });
        // Return the concatenated segments as the normalized XPath, or the fallback if no element is left.
        return normalizedSegments.join('/') || '/html';
    }
    else {
        return '/html';
    }
};
exports.getNormalizedXPath = getNormalizedXPath;
// Gets an XPath from a data-xpath attribute in an HTML excerpt.
const getAttributeXPath = (html) => {
    // If there is no excerpt (e.g. a Nu Html Checker message without an extract):
    if (!html) {
        // Return the fallback XPath, as for an excerpt without a data-xpath attribute.
        return '/html';
    }
    const match = html.match(/ data-xpath="([^" ]+)"/);
    return match ? match[1] : '/html';
};
exports.getAttributeXPath = getAttributeXPath;
// Gets a tag name from an XPath.
const getXPathTagName = (xPath) => {
    return xPath.split('/').pop().replace(/\[.+/, '').toUpperCase();
};
// Gets a catalog index as a string from an XPath, within a checkpoint (the active one by
// default). An XPath the checkpoint's catalog lacks gets a stub entry, keyed from the report's
// monotonic counter so that entries of different checkpoints never collide.
const getXPathCatalogIndex = (report, xPath, checkpoint = report.activeCheckpoint ?? 0) => {
    // The catalog always exists by the time tests cite elements (getCatalog ran first).
    const { catalog } = report;
    report.pathIDs ??= {};
    const pathIDs = (report.pathIDs[checkpoint] ??= {});
    // Get the index of the catalog item with the XPath.
    const index = pathIDs[xPath];
    // If no such item exists (an index of '0' is a match, so test for absence, not falsity):
    if (index === undefined) {
        // Add an item to the catalog, keyed by the counter (or, in a report without one, by the
        // count of items already in it).
        const newIndex = report.catalogNextIndex === undefined
            ? `${Object.keys(catalog).length}`
            : `${report.catalogNextIndex++}`;
        catalog[newIndex] = {
            pathID: xPath,
            tagName: getXPathTagName(xPath),
            checkpoint
        };
        pathIDs[xPath] = newIndex;
        return newIndex;
    }
    return index;
};
exports.getXPathCatalogIndex = getXPathCatalogIndex;
