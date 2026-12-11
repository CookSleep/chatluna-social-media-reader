import { Context } from 'koishi';
import { Config } from '../config';
export declare function parseXiaohongshu(ctx: Context, inputUrl: string, cfg: Config, confirmVideo?: boolean): Promise<{
    extra?: {
        durationSec?: number;
        hasVideo: boolean;
        videoDeferred: boolean;
    };
    platform: "xiaohongshu";
    title: string;
    content: string;
    cover: string;
    author: string;
    url: string;
    images: string[];
    videos: string[];
    audios: any[];
}>;
