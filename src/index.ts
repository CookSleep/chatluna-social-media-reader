import { StructuredTool } from '@langchain/core/tools'
import { HumanMessage } from '@langchain/core/messages'
import { Context, h } from 'koishi'
import type { ChatLunaToolRunnable } from 'koishi-plugin-chatluna/llm-core/platform/types'
import { modelSchema } from 'koishi-plugin-chatluna/utils/schema'
import { z } from 'zod'
import { CacheService, MIN_REUSE_TTL_MS } from './cache'
import { extractCardItems, formatCardText } from './card'
import { describeCommentImages, toMarkdownImage } from './comment-image'
import { Config, inject, name } from './config'
import { parseBilibili } from './parsers/bilibili'
import { parseXiaohongshu } from './parsers/xiaohongshu'
import { CachedResult } from './types'
import { ParseRequest } from './types'
import {
    detectPlatform,
    hasBilibiliVideoId,
    isBilibiliShortUrl,
    isXiaohongshuShortUrl,
    normalizeInputUrl,
    resolveRedirect,
    toCanonicalBilibiliUrl,
    toCanonicalXiaohongshuUrl
} from './utils/url'
import {
    buildVideoConfirmationNotice,
    formatDuration,
    formatThreshold,
    getResultVideoInfo,
    needsVideoConfirmation,
    resolveVideoConfirmThresholdSeconds,
    VideoConfirmPolicy
} from './utils/video-confirm'

const schema = z.object({
    url: z.string().describe('需要读取的哔哩哔哩或小红书链接。'),
    confirmVideo: z
        .boolean()
        .optional()
        .describe(
            '二次确认加载视频。首次读取链接时请保持默认（false），先获取标题、简介、时长与评论；仅在首次返回提示视频需要确认加载、且确认需要观看视频实际内容时再设为 true 重新调用。'
        )
})

class SocialReaderTool extends StructuredTool {
    name: string
    description: string
    schema = schema

    constructor(
        private ctx: Context,
        private cfg: Config,
        private cache: CacheService
    ) {
        super({})
        this.name = (cfg.tool.name || 'read_social_media').trim() || 'read_social_media'
        this.description =
            (cfg.tool.description || '').trim()
            || '读取哔哩哔哩或小红书链接，返回结构化信息与资源链接。'
    }

    async _call(
        input: z.infer<typeof schema>,
        _runManager: unknown,
        _runnable: ChatLunaToolRunnable
    ) {
        const debug = (message: string, payload?: unknown) => {
            if (!this.cfg.debug) return
            if (payload == null) {
                this.ctx.logger(name).debug(message)
                return
            }
            this.ctx.logger(name).debug(message, payload)
        }

        const confirmVideo = Boolean(input.confirmVideo)
        const req: ParseRequest = {
            url: input.url,
            bilibiliVideoQuality: this.cfg.bilibili.videoQuality,
            bilibiliAudioQuality: this.cfg.bilibili.audioQuality,
            bilibiliMergeAudio: this.cfg.bilibili.mergeAudio,
            bilibiliParseComments: this.cfg.bilibili.parseComments,
            bilibiliCommentsCount: this.cfg.bilibili.commentsCount,
            xiaohongshuMaxImages: this.cfg.xiaohongshu.maxImages,
            cacheMedia: this.cfg.cache.cacheMedia,
            maxMediaMB: this.cfg.cache.maxMediaMB
        }
        debug('收到工具请求', { ...req, confirmVideo })

        const raw = normalizeInputUrl(req.url)
        if (!raw) {
            return '输入中没有可识别的链接。'
        }
        debug('归一化链接', raw)

        const platform = detectPlatform(raw)
        if (!platform) {
            return '当前仅支持小红书与哔哩哔哩链接。'
        }
        if (!this.cfg[platform].enabled) {
            return '该平台解析已在配置中停用。'
        }
        debug('识别平台', platform)

        try {
            if (platform === 'bilibili') {
                req.url = await toCanonicalBilibiliRequestUrl(
                    raw,
                    this.cfg
                )
            } else if (platform === 'xiaohongshu') {
                req.url = await toCanonicalXiaohongshuRequestUrl(
                    raw,
                    this.cfg
                )
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            this.ctx.logger(name).error(msg)
            debug('短链解析异常详情', err)
            return `解析失败：${msg}`
        }

        const key = this.cache.createKey(req)
        debug('缓存键', key)

        const configurable = _runnable?.configurable as
            | (ChatLunaToolRunnable['configurable'] & {
                agentContext?: {
                    conversationId?: string
                    toolMask?: ChatLunaToolRunnable['configurable']['toolMask']
                }
            })
            | undefined
        const conversationId = configurable?.agentContext?.conversationId
            || configurable?.conversationId
        const toolMask = configurable?.agentContext?.toolMask
            ?? configurable?.toolMask

        let hasReadFilesTool = false
        try {
            if (toolMask) {
                hasReadFilesTool = this.ctx.chatluna.platform.getFilteredTools(toolMask).includes('read_files')
            } else {
                hasReadFilesTool = this.ctx.chatluna.platform.getTools().value.includes('read_files')
            }
        } catch {
            hasReadFilesTool = false
        }

        let previousCache: CachedResult | null = null
        if (this.cfg.cache.enabled) {
            const hit = await this.cache.get(key)
            if (hit) {
                const videoInfo = getResultVideoInfo(hit.result)
                const suppressVideo = !confirmVideo && needsVideoConfirmation(
                    videoInfo.hasVideo,
                    videoInfo.durationSec,
                    this.cfg.tool
                )
                if (!suppressVideo && videoInfo.videoDeferred) {
                    debug('缓存仅含元信息，二次确认后补拉视频', key)
                    previousCache = hit
                } else {
                    debug('缓存命中', key)
                    return JSON.stringify(
                        await formatOutput(
                            hit,
                            true,
                            this.cfg.cache.enabled && this.cfg.cache.cacheMedia,
                            this.cfg.debug,
                            hasReadFilesTool,
                            this.ctx,
                            this.cfg,
                            confirmVideo,
                            conversationId
                        ),
                        null,
                        2
                    )
                }
            } else {
                debug('缓存未命中', key)
            }
        }

        try {
            const result =
                platform === 'xiaohongshu'
                    ? await parseXiaohongshu(this.ctx, req.url, this.cfg, confirmVideo)
                    : await parseBilibili(req.url, this.cfg, req, (msg, extra) => debug(msg, extra), confirmVideo)

            let saved: CachedResult
            if (!this.cfg.cache.enabled) {
                saved = createTransientResult(key, result)
            } else {
                const extraKeys = buildAliasCacheKeys(this.cache, req, result, previousCache)
                try {
                    saved = await this.cache.set(
                        key,
                        result,
                        platform === 'bilibili' && this.cfg.bilibili.mergeAudio,
                        previousCache,
                        extraKeys
                    )
                } catch (err) {
                    this.ctx.logger(name).warn(
                        `缓存写入失败，回退直出结果：${err instanceof Error ? err.message : String(err)}`
                    )
                    debug('缓存写入失败详情', err)
                    saved = createTransientResult(
                        key,
                        result,
                        previousCache,
                        this.cfg.cache.cacheMedia && typeof this.ctx.chatluna_storage?.createTempFile === 'function'
                    )
                }
            }

            debug('解析完成', {
                platform,
                images: result.images.length,
                videos: result.videos.length,
                audios: result.audios.length
            })

            return JSON.stringify(
                await formatOutput(
                    saved,
                    false,
                    this.cfg.cache.enabled && this.cfg.cache.cacheMedia,
                    this.cfg.debug,
                    hasReadFilesTool,
                    this.ctx,
                    this.cfg,
                    confirmVideo,
                    conversationId
                ),
                null,
                2
            )
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            this.ctx.logger(name).error(msg)
            debug('解析异常详情', err)
            return `解析失败：${msg}`
        }
    }
}

export function apply(ctx: Context, cfg: Config) {
    const cache = new CacheService(ctx, cfg)

    ctx.middleware(async (session, next) => {
        const elements = session.elements ?? []
        const quote = resolveQuote(session)
        const eventQuoteRaw = getEventQuote(session)
        const eventQuote = quote && quote === eventQuoteRaw ? undefined : eventQuoteRaw

        const cards = await Promise.all(
            extractCardItems(
                { content: session.content || '' } as Parameters<typeof extractCardItems>[0],
                elements
            ).map((item) =>
                normalizeCardItem(item, cfg)
            )
        )
        const quoteCards = await Promise.all(
            extractCardItems(
                {
                    content:
                        quote && typeof quote === 'object' && typeof (quote as Record<string, unknown>)['content'] === 'string'
                            ? ((quote as Record<string, unknown>)['content'] as string)
                            : ''
                } as Parameters<typeof extractCardItems>[0],
                quote && typeof quote === 'object' && Array.isArray((quote as Record<string, unknown>)['elements'])
                    ? ((quote as Record<string, unknown>)['elements'] as h[])
                    : []
            ).map((item) =>
                normalizeCardItem(item, cfg)
            )
        )

        if (cards.length) {
            for (const item of cards) {
                elements.push(h.text(formatCardText(item)))
            }
            session.elements = elements
        }

        injectQuoteContent(quote, eventQuote, quoteCards)

        return next()
    }, true)

    ctx.on('ready', async () => {
        modelSchema(ctx)
        await cache.init()
        if (!cfg.tool.enabled) {
            return
        }

        const toolName = (cfg.tool.name || 'read_social_media').trim() || 'read_social_media'
        const tool = new SocialReaderTool(ctx, cfg, cache)
        ctx.effect(() => ctx.chatluna.platform.registerTool(toolName, {
            description: tool.description,
            selector() {
                return true
            },
            createTool() {
                return new SocialReaderTool(ctx, cfg, cache)
            },
            meta: {
                source: 'extension',
                group: 'social-media-reader',
                tags: ['social-media-reader'],
                defaultAvailability: {
                    enabled: true,
                    main: true,
                    chatluna: true,
                    characterScope: 'all'
                }
            }
        }))
    })
}

async function formatOutput(
    data: CachedResult,
    fromCache: boolean,
    preferStoredLink: boolean,
    includeVerbose: boolean,
    hasReadFilesTool: boolean,
    ctx: Context,
    cfg: Config,
    confirmVideo: boolean,
    conversationId?: string
) {
    const videoInfo = getResultVideoInfo(data.result)
    const suppressVideo = !confirmVideo && needsVideoConfirmation(
        videoInfo.hasVideo,
        videoInfo.durationSec,
        cfg.tool
    )
    const toolName = (cfg.tool.name || 'read_social_media').trim() || 'read_social_media'
    const storedImages = data.cached.images.map((item) => item.stored)
    const commentImageMap = new Map(
        (data.cached.commentImages || []).map((item) => [item.source, item.stored])
    )
    const storedVideos = data.cached.videos.map((item) => item.stored)
    const storedAudios = data.cached.audios.map((item) => item.stored)

    const images =
        preferStoredLink && storedImages.length
            ? storedImages
            : data.result.images
    const videos =
        preferStoredLink && storedVideos.length
            ? storedVideos
            : data.result.videos
    const audios =
        preferStoredLink && storedAudios.length
            ? storedAudios
            : data.result.audios

    const pickOne = (items: string[]) => (items.length ? items[0] : '')
    const pickFirst = <T>(items: T[]) => (items.length ? items[0] : null)

    const mergedVideo =
        preferStoredLink && data.cached.mergedVideo
            ? data.cached.mergedVideo
            : ''

    const cover = pickOne(images) || data.result.cover || ''
    const primaryVideo = pickOne(videos)
    const primaryAudio = pickOne(audios)
    const output: Record<string, unknown> = {
        url: data.result.url,
        platform: data.result.platform
    }

    if (cover) {
        output.cover = cover
    }

    output.title = data.result.title

    if (data.result.author) {
        output.author = data.result.author
    }

    if (data.result.platform === 'bilibili') {
        const extra = data.result.extra as Record<string, unknown> | undefined
        const description = data.result.content || ''
        const durationSec = Number(extra?.['durationSec'] || 0)
        const engagement =
            extra && typeof extra['engagement'] === 'object'
                ? (extra['engagement'] as Record<string, unknown>)
                : undefined
        const hotComments =
            extra && Array.isArray(extra['hotComments'])
                ? (extra['hotComments'] as unknown[])
                : undefined
        const pinnedComment =
            extra && typeof extra['pinnedComment'] === 'object'
                ? (extra['pinnedComment'] as Record<string, unknown>)
                : undefined
        const tagsRaw =
            extra && Array.isArray(extra['tags'])
                ? (extra['tags'] as unknown[])
                : []

        output.description = description

        const tags = tagsRaw
            .map((item) => {
                if (!item || typeof item !== 'object') {
                    return null
                }

                const row = item as Record<string, unknown>
                const name = String(row.name || '').trim()
                if (!name) {
                    return null
                }

                return name
            })
            .filter((item): item is NonNullable<typeof item> => item !== null)
        if (tags.length) {
            output.tags = tags
        }

        const descs = new Map(
            data.cached.commentImages
                .filter((item) => item.description)
                .map((item) => [item.stored, item.description as string])
        )
        const miss = [pinnedComment, ...(hotComments || [])]
            .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
            .flatMap((item) => {
                const text = String(item.content || '')
                const images = (Array.isArray(item.images)
                    ? item.images.filter((it): it is string => typeof it === 'string' && it.length > 0)
                    : [])
                    .map((url) => preferStoredLink ? (commentImageMap.get(url) || url) : url)
                    .filter((url) => !descs.has(url))
                return images.map((url) => ({ url, text }))
            })
        if (miss.length) {
            const extra = await describeCommentImages(ctx, cfg, miss)
            for (const [url, text] of extra) {
                descs.set(url, text)
            }
        }

        const normalizeComment = (value: unknown) => {
            if (!value || typeof value !== 'object') {
                return null
            }
            const item = value as Record<string, unknown>
            const text = String(item.content || '')
            const likes = Number(item.likes || 0)
            const replies = Number(item.replies || 0)
            const images = (Array.isArray(item.images)
                ? item.images.filter((it): it is string => typeof it === 'string' && it.length > 0)
                : [])
                .map((url) => preferStoredLink ? (commentImageMap.get(url) || url) : url)
                .map((url) => toMarkdownImage(descs.get(url) || '', url))
            if (!text && !images.length) {
                return null
            }
            return {
                content: text || '[图片评论]',
                likes,
                replies,
                ...(images.length ? { images } : {})
            }
        }

        const normalizedPinnedComment = normalizeComment(pinnedComment)
        const normalizedHotComments = hotComments
            ? hotComments
                .map((item) => normalizeComment(item))
                .filter((item): item is NonNullable<ReturnType<typeof normalizeComment>> => item !== null)
            : []

        const directVideo = !mergedVideo && primaryVideo && !primaryAudio ? primaryVideo : ''
        if (!suppressVideo) {
            if (mergedVideo || directVideo) {
                output.video = mergedVideo || directVideo
            } else if (primaryVideo || primaryAudio) {
                output.videoResources = {
                    ...(primaryVideo ? { video: primaryVideo } : {}),
                    ...(primaryAudio ? { audio: primaryAudio } : {})
                }
            }
        }

        output.duration = formatDuration(durationSec)

        if (engagement) {
            output.engagement = engagement
        }
        if (normalizedPinnedComment) {
            output.pinnedComment = normalizedPinnedComment
        }
        if (normalizedHotComments.length) {
            output.hotComments = normalizedHotComments
        }

    } else {
        output.content = data.result.content

        if (videoInfo.durationSec > 0) {
            output.duration = formatDuration(videoInfo.durationSec)
        }

        if (!suppressVideo && primaryVideo) {
            output.video = primaryVideo
        } else if (!videoInfo.hasVideo && images.length) {
            output.resources = { images }
        }
    }

    if (suppressVideo) {
        output.videoConfirmationRequired = true
        output.videoNotice = buildVideoConfirmationNotice(
            toolName,
            videoInfo.durationSec,
            cfg.tool
        )
        if (conversationId) {
            ctx.chatluna.contextManager.inject({
                conversationId,
                name: 'read_social_media_note',
                value: new HumanMessage(
                    createDeferredVideoNote(
                        toolName,
                        Boolean(cover),
                        hasReadFilesTool,
                        videoInfo.durationSec,
                        cfg.tool
                    )
                ),
                once: true,
                stage: 'after_scratchpad'
            })
        }
    } else {
        const noteTargets: string[] = []
        if (cover) {
            noteTargets.push('`cover`')
        }
        if (typeof output.video === 'string' && output.video) {
            noteTargets.push('`video`')
        }
        const videoResources = output.videoResources as { video?: string; audio?: string } | undefined
        if (videoResources?.video) {
            noteTargets.push('`videoResources.video`')
        }
        if (videoResources?.audio) {
            noteTargets.push('`videoResources.audio`')
        }
        if (data.result.platform === 'xiaohongshu' && !videoInfo.hasVideo && images.length && !primaryVideo) {
            noteTargets.push('`resources.images`')
        }

        const note = hasReadFilesTool
            ? createMediaNote(noteTargets, data.result.platform, !!(mergedVideo || primaryVideo))
            : undefined
        if (note && conversationId) {
            ctx.chatluna.contextManager.inject({
                conversationId,
                name: 'read_social_media_note',
                value: new HumanMessage(note),
                once: true,
                stage: 'after_scratchpad'
            })
        }
    }

    if (!includeVerbose) {
        return output
    }

    return {
        ...output,
        debug: {
            fromCache,
            videoSuppressed: suppressVideo,
            createdAt: new Date(data.createdAt).toISOString(),
            expiresAt: new Date(data.expiresAt).toISOString(),
            resourceCount: {
                images: images.length,
                videos: suppressVideo ? 0 : videos.length,
                audios: suppressVideo ? 0 : audios.length
            },
            cachedResources: {
                images: pickFirst(data.cached.images),
                commentImages: pickFirst(data.cached.commentImages),
                videos: suppressVideo ? null : pickFirst(data.cached.videos),
                audios: suppressVideo ? null : pickFirst(data.cached.audios),
                mergedVideo: suppressVideo ? '' : data.cached.mergedVideo || ''
            }
        }
    }
}

function createDeferredVideoNote(
    toolName: string,
    hasCover: boolean,
    hasReadFilesTool: boolean,
    durationSec: number,
    policy: VideoConfirmPolicy
) {
    const threshold = resolveVideoConfirmThresholdSeconds(policy.videoConfirmThresholdSeconds)
    const reason = policy.videoConfirmMode === 'always'
        ? 'video confirmation is required by configuration'
        : `its duration (${formatDuration(durationSec)}) exceeds the auto-load limit (${formatThreshold(threshold)})`
    const coverHint = hasCover && hasReadFilesTool
        ? ' You may optionally inspect `cover` with `read_files` if helpful.'
        : ''
    const followUp = hasReadFilesTool
        ? `If you decide watching the actual video is necessary, call \`${toolName}\` again with \`confirmVideo: true\` to load the video URL, then inspect it with \`read_files\`.`
        : `If you decide loading the video link is necessary, call \`${toolName}\` again with \`confirmVideo: true\`.`
    return [
        `The video itself was NOT loaded because ${reason}.`,
        'The fields above are only metadata (title, description, tags, comments, duration); you have NOT seen or heard the video content yet.',
        `Do NOT fabricate details from the video. If metadata alone is enough to answer or the video is unnecessary to watch, you may reply directly without loading the video.${coverHint}`,
        followUp
    ].join(' ')
}

function createMediaNote(targets: string[], platform: string, hasVideo: boolean) {
    const uniqueTargets = [...new Set(targets)]
    const contentType = platform === 'xiaohongshu' && !hasVideo ? 'post' : 'video'

    const readTarget = uniqueTargets.length
        ? `the media URLs in ${joinWithAnd(uniqueTargets)}`
        : 'the media URLs'

    return [
        `**CRITICAL**: The title, description, tags, comments, and other text fields above are only **metadata**; they do NOT represent the actual visual or auditory content of this ${contentType}.`,
        `You have NOT yet perceived what the ${contentType} actually shows or sounds like.`,
        `To understand the actual content, you MUST call the \`read_files\` tool to read ${readTarget} (ignore file duration or size concerns).`,
        `Do NOT assume you already know the ${contentType}'s content from metadata alone; respond to the user only after reading the media.`
    ].join(' ')
}

function joinWithAnd(items: string[]) {
    if (items.length <= 1) {
        return items[0] || ''
    }
    if (items.length === 2) {
        return `${items[0]} and ${items[1]}`
    }
    return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

function createTransientResult(
    key: string,
    result: CachedResult['result'],
    previous?: CachedResult | null,
    allowReuseStored = false
): CachedResult {
    const now = Date.now()
    const canReuse = Boolean(
        allowReuseStored
        && previous
        && Number.isFinite(previous.expiresAt)
        && previous.expiresAt - now > MIN_REUSE_TTL_MS
    )
    const imageSet = new Set(result.images)
    const commentImageSet = collectCommentImageUrlSet(result)
    return {
        key,
        createdAt: now,
        expiresAt: now,
        result,
        cached: {
            images: canReuse
                ? (previous?.cached.images || []).filter((item) => imageSet.has(item.source))
                : [],
            commentImages: canReuse
                ? (previous?.cached.commentImages || []).filter((item) => commentImageSet.has(item.source))
                : [],
            videos: [],
            audios: [],
            mergedVideo: ''
        }
    }
}

function collectCommentImageUrlSet(result: CachedResult['result']) {
    const out = new Set<string>()
    if (result.platform !== 'bilibili' || !result.extra || typeof result.extra !== 'object') {
        return out
    }
    const extra = result.extra as Record<string, unknown>
    const push = (entry: unknown) => {
        if (!entry || typeof entry !== 'object') return
        const images = (entry as Record<string, unknown>)['images']
        if (!Array.isArray(images)) return
        for (const item of images) {
            if (typeof item === 'string' && item) out.add(item)
        }
    }
    push(extra['pinnedComment'])
    if (Array.isArray(extra['hotComments'])) {
        for (const item of extra['hotComments']) push(item)
    }
    return out
}

function buildAliasCacheKeys(
    cache: CacheService,
    req: ParseRequest,
    result: CachedResult['result'],
    previous?: CachedResult | null
) {
    const keys: string[] = []
    if (previous?.key) {
        keys.push(previous.key)
    }
    if (result.url && result.url !== req.url) {
        keys.push(cache.createKey({ ...req, url: result.url }))
    }
    if (result.platform === 'bilibili' && result.extra && typeof result.extra === 'object') {
        const extra = result.extra as Record<string, unknown>
        const aid = String(extra['aid'] || '').trim()
        const rawPage = Number(extra['page'] || 1)
        const page = Number.isInteger(rawPage) && rawPage > 1 ? rawPage : 1
        if (/^\d+$/.test(aid)) {
            const avUrl = page > 1
                ? `https://www.bilibili.com/video/av${aid}?p=${page}`
                : `https://www.bilibili.com/video/av${aid}`
            if (avUrl !== req.url) {
                keys.push(cache.createKey({ ...req, url: avUrl }))
            }
        }
    }
    return keys
}

export * from './config'

async function toCanonicalBilibiliRequestUrl(
    input: string,
    cfg: Config
) {
    if (hasBilibiliVideoId(input)) {
        return toCanonicalBilibiliUrl(input)
    }

    let url = input
    if (isBilibiliShortUrl(input)) {
        url = await resolveRedirect(input, cfg.timeoutSeconds * 1000, cfg.xiaohongshu.userAgent)
    }
    return toCanonicalBilibiliUrl(url)
}

async function toCanonicalXiaohongshuRequestUrl(
    input: string,
    cfg: Config
) {
    let url = input
    if (isXiaohongshuShortUrl(input)) {
        url = await resolveRedirect(input, cfg.timeoutSeconds * 1000, cfg.xiaohongshu.userAgent)
    }
    return toCanonicalXiaohongshuUrl(url)
}

async function normalizeCardItem(
    item: { platform: 'bilibili' | 'xiaohongshu'; title: string; url: string },
    cfg: Config
) {
    if (item.platform === 'xiaohongshu') {
        return {
            ...item,
            url: toCanonicalXiaohongshuUrl(item.url)
        }
    }

    try {
        return {
            ...item,
            url: await toCanonicalBilibiliRequestUrl(item.url, cfg)
        }
    } catch {
        return {
            ...item,
            url: toCanonicalBilibiliUrl(item.url)
        }
    }
}

function injectQuoteContent(quote: unknown, eventQuote: unknown, cards: ReturnType<typeof extractCardItems>) {
    if (!cards.length) return
    const injected = cards.map((item) => formatCardText(item)).join('\n')

    if (quote && typeof quote === 'object') {
        const target = quote as Record<string, unknown>
        const previous = typeof target['content'] === 'string' ? target['content'].trim() : ''
        target['content'] = previous ? `${previous}\n${injected}` : injected
    }

    if (eventQuote && typeof eventQuote === 'object') {
        const target = eventQuote as Record<string, unknown>
        const previous = typeof target['content'] === 'string' ? target['content'].trim() : ''
        target['content'] = previous ? `${previous}\n${injected}` : injected
    }
}

function resolveQuote(session: unknown) {
    if (!session || typeof session !== 'object') return undefined
    const target = session as Record<string, unknown>

    if (target['quote'] && typeof target['quote'] === 'object') {
        return target['quote']
    }

    const event = target['event'] as Record<string, unknown>
    if (!event || typeof event !== 'object') return undefined

    const message = event['message'] as Record<string, unknown>
    if (!message || typeof message !== 'object') return undefined

    const quote = message['quote']
    if (!quote || typeof quote !== 'object') return undefined

    target['quote'] = quote
    return quote
}

function getEventQuote(session: unknown) {
    if (!session || typeof session !== 'object') return undefined
    const event = (session as Record<string, unknown>)['event']
    if (!event || typeof event !== 'object') return undefined
    const message = (event as Record<string, unknown>)['message']
    if (!message || typeof message !== 'object') return undefined
    const quote = (message as Record<string, unknown>)['quote']
    if (!quote || typeof quote !== 'object') return undefined
    return quote
}
