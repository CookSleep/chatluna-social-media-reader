import type { SocialParseResult } from '../types.js'

export type VideoConfirmMode = 'duration' | 'always' | 'never'

export interface VideoConfirmPolicy {
    videoConfirmMode: VideoConfirmMode
    videoConfirmThresholdSeconds?: number
}

export const DEFAULT_VIDEO_CONFIRM_THRESHOLD_SECONDS = 10 * 60

export interface ResultVideoInfo {
    hasVideo: boolean
    durationSec: number
    videoDeferred: boolean
}

export function resolveVideoConfirmThresholdSeconds(value?: number) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 1
        ? Math.floor(value)
        : DEFAULT_VIDEO_CONFIRM_THRESHOLD_SECONDS
}

export function needsVideoConfirmation(
    hasVideo: boolean,
    durationSec: number,
    policy: VideoConfirmPolicy
): boolean {
    if (!hasVideo) {
        return false
    }
    if (policy.videoConfirmMode === 'never') {
        return false
    }
    if (policy.videoConfirmMode === 'always') {
        return true
    }
    const threshold = resolveVideoConfirmThresholdSeconds(policy.videoConfirmThresholdSeconds)
    return Number.isFinite(durationSec) && durationSec > threshold
}

export function getResultVideoInfo(result: SocialParseResult): ResultVideoInfo {
    const extra = result.extra as Record<string, unknown> | undefined
    const rawDuration = Number(extra?.['durationSec'] || 0)
    const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0
    const videoDeferred = Boolean(extra?.['videoDeferred'])
    const hasVideo =
        videoDeferred
        || Boolean(extra?.['hasVideo'])
        || result.videos.length > 0
        || (result.platform === 'bilibili' && durationSec > 0)

    return {
        hasVideo,
        durationSec,
        videoDeferred
    }
}

export function formatDuration(totalSeconds: number) {
    const sec = Number.isFinite(totalSeconds) && totalSeconds > 0
        ? Math.floor(totalSeconds)
        : 0
    const h = Math.floor(sec / 3600)
    const m = Math.floor((sec % 3600) / 60)
    const s = sec % 60
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatThreshold(totalSeconds: number) {
    const sec = Math.max(1, Math.floor(totalSeconds))
    if (sec % 60 === 0) {
        return `${sec / 60} 分钟`
    }
    if (sec > 60) {
        const m = Math.floor(sec / 60)
        const s = sec % 60
        return `${m} 分 ${s} 秒`
    }
    return `${sec} 秒`
}

export function buildVideoConfirmationNotice(
    toolName: string,
    durationSec: number,
    policy: VideoConfirmPolicy
) {
    if (policy.videoConfirmMode === 'always') {
        const durationPart = durationSec > 0 ? `（视频时长 ${formatDuration(durationSec)}）` : ''
        return `当前配置要求加载视频前进行二次确认${durationPart}，本次仅返回元信息与封面，未将视频注入上下文。请先根据标题、简介/正文、封面等信息判断是否需要观看；若确认需要观看视频实际内容，请携带 confirmVideo: true 重新调用 ${toolName} 工具。`
    }

    const threshold = resolveVideoConfirmThresholdSeconds(policy.videoConfirmThresholdSeconds)
    return `该视频时长为 ${formatDuration(durationSec)}，超过自动注入阈值（${formatThreshold(threshold)}），本次仅返回元信息与封面，未将视频注入上下文。请先根据标题、简介/正文、封面等信息判断是否需要观看；若确认需要观看视频实际内容，请携带 confirmVideo: true 重新调用 ${toolName} 工具。`
}
