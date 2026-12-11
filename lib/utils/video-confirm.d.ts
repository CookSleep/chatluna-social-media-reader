import type { SocialParseResult } from '../types.js';
export type VideoConfirmMode = 'duration' | 'always' | 'never';
export interface VideoConfirmPolicy {
    videoConfirmMode: VideoConfirmMode;
    videoConfirmThresholdSeconds?: number;
}
export declare const DEFAULT_VIDEO_CONFIRM_THRESHOLD_SECONDS: number;
export interface ResultVideoInfo {
    hasVideo: boolean;
    durationSec: number;
    videoDeferred: boolean;
}
export declare function resolveVideoConfirmThresholdSeconds(value?: number): number;
export declare function needsVideoConfirmation(hasVideo: boolean, durationSec: number, policy: VideoConfirmPolicy): boolean;
export declare function getResultVideoInfo(result: SocialParseResult): ResultVideoInfo;
export declare function formatDuration(totalSeconds: number): string;
export declare function formatThreshold(totalSeconds: number): string;
export declare function buildVideoConfirmationNotice(toolName: string, durationSec: number, policy: VideoConfirmPolicy): string;
