import type { Page } from 'playwright';
export interface Settlement {
    settled: boolean;
    elapsedMs: number;
}
export declare const settleLimitMs = 5000;
export declare const unsettledLimitMs = 1000;
export declare const trackRequests: (page: Page) => void;
export declare const settle: (page: Page, limitMs?: number) => Promise<Settlement>;
