import type { Page } from 'playwright';
import type { LateContent } from '../types';
export type Kinds = Record<string, number>;
export interface LateContentWatch {
    lateContent: LateContent;
    kinds: Kinds;
}
export declare const watchLateContent: (page: Page, watchMs: number) => Promise<LateContentWatch | null>;
export declare const getLateContentWaitMs: (lateContent: LateContent | null | undefined) => number;
export declare const awaitLateContent: (page: Page, lateContent: LateContent | null | undefined, kinds: Kinds | null | undefined) => Promise<void>;
