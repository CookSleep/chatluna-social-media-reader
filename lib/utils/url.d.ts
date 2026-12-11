import { SocialPlatform } from '../types';
export declare function normalizeInputUrl(raw: string): string;
export declare function detectPlatform(url: string): SocialPlatform | null;
export declare function isBilibiliShortUrl(input: string): boolean;
export declare function isXiaohongshuShortUrl(input: string): boolean;
export declare function isShortUrl(input: string, platform: SocialPlatform): boolean;
export declare function extractBilibiliVideoId(input: string): {
    type: 'bv' | 'av';
    value: string;
} | null;
export declare function hasBilibiliVideoId(input: string): boolean;
export declare function toCanonicalBilibiliUrl(input: string): string;
export declare function toCanonicalXiaohongshuUrl(input: string): string;
export declare function resolveRedirect(input: string, timeoutMs: number, userAgent?: string): Promise<string>;
