import type { ReadConfig as Config } from '../config.js';
import { ParseRequest } from '../types.js';
export declare function parseBilibili(inputUrl: string, cfg: Config, req: ParseRequest, debug?: (msg: string, extra?: unknown) => void, confirmVideo?: boolean): Promise<{
    platform: "bilibili";
    title: string;
    content: string;
    cover: string;
    author: string;
    url: string;
    images: string[];
    videos: string[];
    audios: string[];
    extra: {
        bvid: string;
        aid: string;
        cid: string;
        tags: BilibiliTagItem[];
        durationSec: number;
        hasVideo: boolean;
        videoDeferred: boolean;
        videoQuality: 360 | 480 | 720;
        audioQuality: 64 | 132 | 192;
        videoCodecId: number;
        streamMode: "dash" | "mp4";
        page: number;
        engagement: {
            view: number;
            like: number;
            coin: number;
            favorite: number;
            share: number;
            comment: number;
        };
        pinnedComment: BilibiliHotComment | null;
        hotComments: BilibiliHotComment[];
    };
}>;
interface BilibiliHotComment {
    content: string;
    likes: number;
    replies: number;
    images?: string[];
}
interface BilibiliTagItem {
    name: string;
}
export {};
