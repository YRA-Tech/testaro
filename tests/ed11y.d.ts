import type { Page } from 'playwright';
import type { Report, StandardResult } from '../types';
interface Ed11yNativeInstance {
    test: string;
    type: 'error' | 'warning';
    title: string;
    content: string;
    html: string;
    xPath: string | null | undefined;
}
interface Ed11yNativeResult {
    resultCount?: number;
    errorCount?: number;
    warningCount?: number;
    results?: Ed11yNativeInstance[];
    toolErrors?: string[];
    prevented?: boolean;
    error?: string;
}
export declare const reporter: (page: Page, report: Report, actIndex: number) => Promise<{
    data: {
        prevented?: boolean;
        error?: string;
    };
    result: {
        nativeResult: Ed11yNativeResult;
        standardResult: StandardResult;
    };
}>;
export {};
