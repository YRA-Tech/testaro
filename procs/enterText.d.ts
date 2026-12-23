import type { ElementHandle, Page } from 'playwright';
export type TextEntryError = 'notEditable' | 'focusLost' | 'refused';
export interface TextEntryOptions {
    page: Page;
    element: ElementHandle<HTMLElement | SVGElement>;
    text: string;
    timeLimit?: number;
}
export declare const textEntryMessages: Record<TextEntryError, string>;
export declare const enterText: ({ page, element, text, timeLimit }: TextEntryOptions) => Promise<TextEntryError | ''>;
