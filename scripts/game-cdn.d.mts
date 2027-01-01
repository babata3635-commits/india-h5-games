export const CDN_SKIP: string[];
export function usesCdn(slug: string): boolean;
export const CDN_TIMEOUT_MS: number;
export function cdnOrigin(env: Record<string, string | undefined>): string;
export function rewriteIndexForCdn(html: string, origin: string, slug: string): string;
