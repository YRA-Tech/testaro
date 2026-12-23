"use strict";
/*
  © 2026 Jeff Witt.

  Licensed under the MIT License. See LICENSE file at the project root or
  https://opensource.org/license/mit/ for details.

  SPDX-License-Identifier: MIT
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.enterText = exports.textEntryMessages = void 0;
// CONSTANTS
// Explanations of the errors. None contains the text, which may be a secret.
exports.textEntryMessages = {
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
const tryInPage = (element, { text, sendBeforeInput }) => {
    // If the element is editable content, leave it to fill.
    if (element.isContentEditable) {
        return 'useFill';
    }
    // Get the field: the element or, as fill does, the control that it labels.
    const field = element.matches('input, textarea')
        ? element
        : element.closest('label')?.control;
    const textTypes = ['email', 'number', 'password', 'search', 'tel', 'text', 'textarea', 'url'];
    // If it is not a text field, or is to be emptied, leave it to fill.
    if (!field || !textTypes.includes(field.type) || !text) {
        return 'useFill';
    }
    // Within its document or shadow root, because the active element of a document that contains a shadow root is the host.
    const hasFocus = () => field.getRootNode().activeElement === field;
    field.focus();
    if (!hasFocus()) {
        return 'focusLost';
    }
    field.select();
    if (sendBeforeInput) {
        const event = new InputEvent('beforeinput', {
            inputType: 'insertText', data: text, bubbles: true, cancelable: true, composed: true
        });
        // If the page canceled the event, it handles the text itself, as some masked fields do.
        if (!field.dispatchEvent(event)) {
            return 'entered';
        }
        // If a handler of the event moved the focus, do not enter the text.
        if (!hasFocus()) {
            return 'focusLost';
        }
    }
    return field.ownerDocument.execCommand('insertText', false, text) ? 'entered' : 'refused';
};
// Replaces the value of a field. Returns '' if the text was entered, or why it was not.
const enterText = async ({ page, element, text, timeLimit = editableTimeLimit }) => {
    const deadline = Date.now() + timeLimit;
    const getTimeout = () => Math.max(1, deadline - Date.now());
    // Wait until the element can be edited.
    try {
        await element.waitForElementState('visible', { timeout: getTimeout() });
        await element.waitForElementState('editable', { timeout: getTimeout() });
    }
    catch (error) {
        return 'notEditable';
    }
    const sendBeforeInput = page.context().browser()?.browserType().name() !== 'webkit';
    let result = 'focusLost';
    // Try to enter the text, again if the page moved the focus.
    for (let tries = 0; tries < maxTries && result === 'focusLost'; tries++) {
        if (tries) {
            await page.waitForTimeout(retryDelay);
        }
        try {
            result = await element.evaluate(tryInPage, { text, sendBeforeInput });
        }
        // If the element or its page has gone:
        catch (error) {
            result = 'refused';
        }
    }
    // If the element is of another kind (a date or color input, editable content), let Playwright fill it.
    if (result === 'useFill') {
        try {
            await element.fill(text, { timeout: getTimeout() });
            return '';
        }
        // Do not report the error of Playwright, because it contains the text.
        catch (error) {
            return 'refused';
        }
    }
    return result === 'entered' ? '' : result;
};
exports.enterText = enterText;
