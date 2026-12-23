/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/

// IMPORTS

import type {ElementHandle, Page} from 'playwright';

/*
  enterText
  Replaces the value of a text field, for the default ('efficient') interaction modality. A modality that imitates a user's keystrokes needs its own function, because this one sends the page no key events (nor does Playwright's fill).

  Playwright's fill focuses the field in one message to the browser and sends the text in a second one, which enters the text into whatever element has the focus by then. If the page moves the focus between the two (late autofocus, a dialog that opens, a frame that takes the focus), the text goes elsewhere, and fill reports success. Here, one call in the page focuses the field, checks that it has the focus, and enters the text, so nothing in the page can run in between except the page's own handlers of the events that this causes; the focus is checked again after those that precede the entry.

  Compiled to enterText.js by tsc (issue #73); edit this file, not the emitted one.
*/

// TYPES

// Why text was not entered.
export type TextEntryError = 'notEditable' | 'focusLost' | 'refused';
// What a try in the page did. 'useFill' means that the element is not a text field.
type EntryTry = 'entered' | 'useFill' | 'focusLost' | 'refused';
// The arguments of enterText.
export interface TextEntryOptions {
  page: Page;
  element: ElementHandle<HTMLElement | SVGElement>;
  text: string;
  // Milliseconds to wait for the element to become visible, enabled, and editable.
  timeLimit?: number;
}

// CONSTANTS

// Explanations of the errors. None contains the text, which may be a secret.
export const textEntryMessages: Record<TextEntryError, string> = {
  notEditable: 'ERROR: Text not entered, because the element did not become editable in time',
  focusLost: 'ERROR: Text not entered, because the element did not keep the focus',
  refused: 'ERROR: Text not entered, because the element did not accept it'
};
// Milliseconds to wait for a field to become editable. (Playwright's default is disabled by launch.)
const editableTimeLimit = 10000;
// Number of times to try to enter the text when the page moves the focus, and milliseconds between.
const maxTries = 5;
const retryDelay = 100;

// FUNCTIONS

/*
  Tries to replace the value of a field. Runs inside the page, so it must be closure-free.
  Text entered with execCommand causes the same input event, and the same limits (maxlength, the characters that a number field accepts), as typed text. WebKit sends a beforeinput event for it, but Chromium and Firefox do not, so one is sent here for them, as fill would have caused.
*/
const tryInPage = (
  element: Element, {text, sendBeforeInput}: {text: string; sendBeforeInput: boolean}
): EntryTry => {
  // If the element is editable content, leave it to fill.
  if ((element as HTMLElement).isContentEditable) {
    return 'useFill';
  }
  // Get the field: the element or, as fill does, the control that it labels.
  const field = element.matches('input, textarea')
    ? element as HTMLInputElement
    : element.closest('label')?.control as HTMLInputElement | null | undefined;
  const textTypes = ['email', 'number', 'password', 'search', 'tel', 'text', 'textarea', 'url'];
  // If it is not a text field, or is to be emptied, leave it to fill.
  if (! field || ! textTypes.includes(field.type) || ! text) {
    return 'useFill';
  }
  // Within its document or shadow root, because the active element of a document that contains a shadow root is the host.
  const hasFocus = () => (field.getRootNode() as Document | ShadowRoot).activeElement === field;
  field.focus();
  if (! hasFocus()) {
    return 'focusLost';
  }
  field.select();
  if (sendBeforeInput) {
    const event = new InputEvent('beforeinput', {
      inputType: 'insertText', data: text, bubbles: true, cancelable: true, composed: true
    });
    // If the page canceled the event, it handles the text itself, as some masked fields do.
    if (! field.dispatchEvent(event)) {
      return 'entered';
    }
    // If a handler of the event moved the focus, do not enter the text.
    if (! hasFocus()) {
      return 'focusLost';
    }
  }
  return field.ownerDocument.execCommand('insertText', false, text) ? 'entered' : 'refused';
};
// Replaces the value of a field. Returns '' if the text was entered, or why it was not.
export const enterText = async (
  {page, element, text, timeLimit = editableTimeLimit}: TextEntryOptions
): Promise<TextEntryError | ''> => {
  const deadline = Date.now() + timeLimit;
  const getTimeout = () => Math.max(1, deadline - Date.now());
  // Wait until the element can be edited.
  try {
    await element.waitForElementState('visible', {timeout: getTimeout()});
    await element.waitForElementState('editable', {timeout: getTimeout()});
  }
  catch(error) {
    return 'notEditable';
  }
  const sendBeforeInput = page.context().browser()?.browserType().name() !== 'webkit';
  let result: EntryTry = 'focusLost';
  // Try to enter the text, again if the page moved the focus.
  for (let tries = 0; tries < maxTries && result === 'focusLost'; tries++) {
    if (tries) {
      await page.waitForTimeout(retryDelay);
    }
    try {
      result = await element.evaluate(tryInPage, {text, sendBeforeInput});
    }
    // If the element or its page has gone:
    catch(error) {
      result = 'refused';
    }
  }
  // If the element is of another kind (a date or color input, editable content), let Playwright fill it.
  if (result === 'useFill') {
    try {
      await element.fill(text, {timeout: getTimeout()});
      return '';
    }
    // Do not report the error of Playwright, because it contains the text.
    catch(error) {
      return 'refused';
    }
  }
  return result === 'entered' ? '' : result;
};
