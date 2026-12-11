import type { ReadConfig as Config } from '../config.js';
export declare function parseXiaohongshu(inputUrl: string, cfg: Config, confirmVideo?: boolean): Promise<{
    platform: "xiaohongshu";
    title: string;
    content: string;
    cover: string;
    author: string;
    url: string;
    images: string[];
    videos: string[];
    audios: never[];
    extra?: {
        hasVideo: boolean;
        videoDeferred: boolean;
        durationSec?: number | undefined;
    } | undefined;
}>;
