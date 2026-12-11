import type { SocialPlatform } from '../types.js';
export declare function isBilibiliShortUrl(raw: string): boolean;
export declare function isXiaohongshuShortUrl(raw: string): boolean;
export declare function isShortUrl(raw: string, platform: SocialPlatform): boolean;
export declare function extractBilibiliVideoId(input: string): {
    type: 'bv' | 'av';
    value: string;
} | null;
export declare function hasBilibiliVideoId(input: string): boolean;
export declare function toCanonicalBilibiliUrl(input: string): string;
export declare function toCanonicalXiaohongshuUrl(input: string): string;
export declare function normalizeInputUrl(raw: string): string;
export declare function detectPlatform(raw: string): SocialPlatform | null;
export declare function isMediaUrl(raw: string): boolean;
export declare function fetchMedia(input: string, options: RequestInit): Promise<Response>;
export declare function fetchPost(input: string, options: RequestInit): Promise<Response>;
export declare function resolveRedirect(input: string, timeout: number, signal?: AbortSignal, userAgent?: string): Promise<string>;
export declare function readLimited(response: Response, maxBytes: number): Promise<Buffer<ArrayBuffer>>;
