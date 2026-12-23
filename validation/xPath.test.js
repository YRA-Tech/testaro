/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

/*
  xPath.test.js
  Unit tests of getNormalizedXPath (procs/xPath.ts), which converts the XPaths that alfa and aslint report to the form in which the catalog writes the XPath of an element (window.getXPath in procs/xPathScript.ts). They need no browser. They cover #245: the last step of every XPath was removed, so each alfa and aslint instance cited the parent of the element that the tool reported. The input XPaths are those that the two tools gave for a test page; the expected XPaths are the pathID values of the catalog of that page.
*/

const test = require('node:test');
const assert = require('node:assert/strict');
const {getNormalizedXPath} = require('../procs/xPath');

// Asserts the normalized XPath of each [reported XPath, expected XPath] pair.
const assertAll = pairs => {
  for (const [reported, expected] of pairs) {
    assert.equal(getNormalizedXPath(reported), expected, `from ${JSON.stringify(reported)}`);
  }
};

test('an alfa XPath of an element keeps its last step', () => {
  assertAll([
    [
      '/html[1]/body[1]/main[1]/nav[1]/div[1]/a[1]/img[1]',
      '/html/body/main[1]/nav[1]/div[1]/a[1]/img[1]'
    ],
    ['/html[1]/body[1]/main[1]/p[2]/button[1]', '/html/body/main[1]/p[2]/button[1]'],
    ['/html[1]/head[1]/meta[2]', '/html/head[1]/meta[2]'],
    ['/html[1]/body[1]/main[1]/div[1]/svg[1]', '/html/body/main[1]/div[1]/svg[1]']
  ]);
});

test('XPaths of sibling elements stay distinct', () => {
  assert.notEqual(
    getNormalizedXPath('/html[1]/body[1]/main[1]/p[1]'),
    getNormalizedXPath('/html[1]/body[1]/main[1]/p[2]')
  );
});

test('an aslint XPath of an element keeps its last step and gets its subscripts', () => {
  assertAll([
    ['.//html/body/main/nav/div/a/img', '/html/body/main[1]/nav[1]/div[1]/a[1]/img[1]'],
    ['.//html/body/main/p[2]/button', '/html/body/main[1]/p[2]/button[1]'],
    ['.//html/head/meta[2]', '/html/head[1]/meta[2]'],
    ['.//html/body/main/table/tbody/tr[2]/td/img', '/html/body/main[1]/table[1]/tbody[1]/tr[2]/td[1]/img[1]']
  ]);
});

test('the html and body elements have no subscript and are not removed', () => {
  assertAll([
    ['/html[1]', '/html'],
    ['.//html', '/html'],
    ['/html[1]/body[1]', '/html/body'],
    ['.//html/body', '/html/body']
  ]);
});

test('the document and an absent XPath get the fallback', () => {
  assertAll([
    ['/', '/html'],
    ['', '/html'],
    [null, '/html'],
    [undefined, '/html']
  ]);
});

test('only html[1] and body[1] lose their subscript, not tbody[1]', () => {
  assertAll([
    [
      '/html[1]/body[1]/main[1]/table[1]/tbody[1]/tr[2]/td[1]/img[1]',
      '/html/body/main[1]/table[1]/tbody[1]/tr[2]/td[1]/img[1]'
    ],
    ['/html[1]/body[1]/table[1]/tbody[1]', '/html/body/table[1]/tbody[1]']
  ]);
});

test('a final step that is not an element is removed', () => {
  assertAll([
    // alfa
    ['/html[1]/body[1]/main[1]/p[2]/text()[1]', '/html/body/main[1]/p[2]'],
    ['/html[1]/body[1]/main[1]/comment()[2]', '/html/body/main[1]'],
    ['/html[1]/body[1]/main[1]/node()[3]', '/html/body/main[1]'],
    ['/html[1]/body[1]/div[2]/@aria-foo', '/html/body/div[2]'],
    ['/html[1]/@lang', '/html'],
    // aslint
    ['.//html/body/main/p[2]/text()', '/html/body/main[1]/p[2]'],
    ['.//html/body/main/comment()', '/html/body/main[1]'],
    ['.//html/body/main/nav/div/a/img/@alt', '/html/body/main[1]/nav[1]/div[1]/a[1]/img[1]']
  ]);
});

test('a custom element is an element', () => {
  assertAll([
    ['/html[1]/body[1]/main[1]/my-button[1]', '/html/body/main[1]/my-button[1]'],
    ['.//html/body/main/my-button', '/html/body/main[1]/my-button[1]']
  ]);
});

test('an svg step in the aslint notation becomes a tag name', () => {
  assertAll([
    ['.//html/body/main/div/*[name()=\'svg\']', '/html/body/main[1]/div[1]/svg[1]'],
    ['.//html/body/main/div/*[name()=\'svg\'][2]', '/html/body/main[1]/div[1]/svg[2]'],
    ['.//html/body/main/div/*[name()=\'svg\']/circle', '/html/body/main[1]/div[1]/svg[1]/circle[1]']
  ]);
});

test('tag names are in lower case, as in the catalog', () => {
  assertAll([
    [
      '/html[1]/body[1]/main[1]/div[2]/svg[1]/foreignObject[1]/img[1]',
      '/html/body/main[1]/div[2]/svg[1]/foreignobject[1]/img[1]'
    ]
  ]);
});

test('an XPath with no element step gets the fallback', () => {
  assertAll([
    ['/text()[1]', '/html'],
    ['/comment()[1]', '/html']
  ]);
});

test('an alfa composed path keeps its shadow roots, as the catalog writes them (#267)', () => {
  assertAll([
    [
      '/html[1]/body[1]/main[1]/p[1]/x-pill[2]/shadow-root()/a[1]',
      '/html/body/main[1]/p[1]/x-pill[2]/#shadow-root/a[1]'
    ],
    [
      '/html[1]/body[1]/main[1]/x-card[1]/shadow-root()/div[1]/x-pill[1]/shadow-root()/a[1]',
      '/html/body/main[1]/x-card[1]/#shadow-root/div[1]/x-pill[1]/#shadow-root/a[1]'
    ],
    // A path that is already in the catalog's form is unchanged.
    [
      '/html/body/main[1]/p[1]/x-pill[2]/#shadow-root/a[1]',
      '/html/body/main[1]/p[1]/x-pill[2]/#shadow-root/a[1]'
    ]
  ]);
});

test('a node that is not an element, in a shadow root, gets the XPath of its element (#267)', () => {
  assertAll([
    // A text node of an element in a shadow root: the element.
    [
      '/html[1]/body[1]/x-pill[1]/shadow-root()/a[1]/text()[1]',
      '/html/body/x-pill[1]/#shadow-root/a[1]'
    ],
    // A text node that is a child of the shadow root, and the shadow root itself: the shadow host.
    ['/html[1]/body[1]/x-pill[1]/shadow-root()/text()[1]', '/html/body/x-pill[1]'],
    ['/html[1]/body[1]/x-pill[1]/shadow-root()', '/html/body/x-pill[1]']
  ]);
});

test('elements in the shadow roots of sibling hosts stay distinct (#267)', () => {
  assert.notEqual(
    getNormalizedXPath('/html[1]/body[1]/x-pill[1]/shadow-root()/a[1]'),
    getNormalizedXPath('/html[1]/body[1]/x-pill[2]/shadow-root()/a[1]')
  );
});
