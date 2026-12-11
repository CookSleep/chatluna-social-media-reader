import { modelAddressSchema, Schema } from '@chatluna/schema'
import { DEFAULT_VIDEO_CONFIRM_THRESHOLD_SECONDS, type VideoConfirmMode } from './utils/video-confirm.js'

export const DEFAULT_COMMENT_IMAGE_PROMPT = '你是一个AI图像描述引擎。请结合图片本身与附带的评论文字，对输入的评论区图片给出30-120字的内容描述。描述应以图片本身为主，只在评论文字确实有助于理解时再引用评论文字。你不应评判或提及时间（若存在）的真实性，你的任务仅仅是描述其本身。'

export interface Config {
    timeoutSeconds: number
    mediaDownloadConcurrency: number
    debug: boolean
    tool: {
        enabled: boolean
        name: string
        description: string
        videoConfirmMode: VideoConfirmMode
        videoConfirmThresholdSeconds?: number
    }
    cache: {
        enabled: boolean
        ttlSeconds: number
        cacheMedia: boolean
        maxMediaMB: number
    }
    xiaohongshu: {
        enabled: boolean
        userAgent: string
        maxRetries: number
        maxImages: number
    }
    bilibili: {
        enabled: boolean
        videoQuality: 360 | 480 | 720
        audioQuality: 64 | 132 | 192
        maxDescLength: number
        mergeAudio: boolean
        parseComments: boolean
        commentsCount: number
        describeCommentImages: boolean
    }
    commentImageService: {
        model: string
        prompt: string
        taskConcurrency: number
    }
}

export const Config: Schema<Config> = Schema.intersect([
    Schema.object({
        timeoutSeconds: Schema.number().min(1).max(120).default(15).description('网络请求超时（秒）'),
        mediaDownloadConcurrency: Schema.number().min(1).max(20).default(6).description('媒体下载并发数'),
        debug: Schema.boolean().default(false).description('输出调试日志')
    }).description('基础设置'),
    Schema.object({
        tool: Schema.intersect([
            Schema.object({
                enabled: Schema.boolean().default(true).description('注册 ChatLuna 工具'),
                name: Schema.string().default('read_social_media').description('工具名称'),
                description: Schema.string()
                    .default('读取哔哩哔哩或小红书链接，返回结构化信息与媒体资源链接')
                    .description('工具描述'),
                videoConfirmMode: Schema.union([
                    Schema.const('duration').description('超过时长阈值时需二次确认（默认）'),
                    Schema.const('always').description('所有视频均需二次确认'),
                    Schema.const('never').description('始终自动注入，不需要二次确认')
                ])
                    .default('duration')
                    .description('视频二次确认策略（触发确认时仅先返回元信息与封面，待模型携带 `confirmVideo: true` 重新调用后再注入视频）') as Schema<VideoConfirmMode>
            }),
            Schema.union([
                Schema.object({
                    videoConfirmMode: Schema.const('always').required()
                }),
                Schema.object({
                    videoConfirmMode: Schema.const('never').required()
                }),
                Schema.object({
                    videoConfirmMode: Schema.const('duration'),
                    videoConfirmThresholdSeconds: Schema.number()
                        .min(1)
                        .step(1)
                        .default(DEFAULT_VIDEO_CONFIRM_THRESHOLD_SECONDS)
                        .description('触发二次确认的视频时长阈值（秒，默认 600 即 10 分钟；超过该时长的视频需模型二次确认后注入上下文）')
                })
            ])
        ]).description('工具设置') as Schema<Config['tool']>
    }),
    Schema.object({
        cache: Schema.object({
            enabled: Schema.boolean().default(true).description('启用读取缓存'),
            ttlSeconds: Schema.number().default(24 * 60 * 60).min(60).description('缓存有效期（秒）'),
            cacheMedia: Schema.boolean()
                .default(true)
                .description('缓存媒体文件到 V2 文件存储'),
            maxMediaMB: Schema.number()
                .min(1)
                .max(100)
                .default(20)
                .description('单个媒体下载上限（MB，按 Base64 URL 编码后大小计算）')
        }).description('缓存设置')
    }),
    Schema.object({
        xiaohongshu: Schema.object({
            enabled: Schema.boolean().default(true).description('启用小红书解析'),
            userAgent: Schema.string()
                .default('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')
                .description('抓取页面使用的 User-Agent'),
            maxRetries: Schema.number().default(3).min(1).max(6).description('抓取重试次数'),
            maxImages: Schema.number().default(10).min(1).max(40).description('最多返回图片数量')
        }).description('小红书设置'),
        bilibili: Schema.object({
            enabled: Schema.boolean().default(true).description('启用 B 站解析'),
            parseComments: Schema.boolean()
                .default(false)
                .description('启用后解析 B 站评论区热评前 N 条，并在有置顶时额外输出 `pinnedComment` 字段'),
            commentsCount: Schema.number()
                .default(5)
                .min(1)
                .max(20)
                .description('B 站热评解析条数'),
            videoQuality: Schema.union([
                Schema.const(360).description('360P（默认）'),
                Schema.const(480).description('480P（仅回退 DASH 时生效，直出 MP4 时回落 360P）'),
                Schema.const(720).description('720P（直出 MP4 超体积上限时自动降为 360P）')
            ])
                .default(360)
                .description('视频清晰度（默认优先直出单段 MP4；过大可能导致超出请求中内联文件的大小限制）') as Schema<Config['bilibili']['videoQuality']>,
            audioQuality: Schema.union([
                Schema.const(64).description('64K（默认）'),
                Schema.const(132).description('132K'),
                Schema.const(192).description('192K')
            ])
                .default(64)
                .description('音频码率（仅回退 DASH 音视频分离流时生效，过大可能导致超出请求中内联文件的大小限制）') as Schema<Config['bilibili']['audioQuality']>,
            maxDescLength: Schema.number().default(500).min(20).max(1000).description('简介最长字符数'),
            mergeAudio: Schema.boolean()
                .default(true)
                .description('回退到 DASH 音视频分离流时合并视频和音频（使用系统 ffmpeg）'),
            describeCommentImages: Schema.boolean()
                .default(true)
                .description('为评论区图像生成文本描述')
        }).description('B 站设置')
    }),
    Schema.object({
        commentImageService: Schema.object({
            model: modelAddressSchema({ modality: 'chat', default: '', description: '用于评论区图像描述的多模态模型' }),
            prompt: Schema.string().role('textarea').default(DEFAULT_COMMENT_IMAGE_PROMPT).description('评论区图像描述提示词'),
            taskConcurrency: Schema.number().min(1).max(20).default(20).description('评论区图像描述并发数')
        }).description('评论区图像描述服务')
    })
])

export const name = 'chatluna-social-media-reader'

export const usage = '读取聊天中分享的哔哩哔哩视频和小红书笔记，也可由模型主动调用工具。启用音视频混流时，系统需提供 ffmpeg。'
export const inject = { required: ['chat', 'tools', 'model', 'database', 'timer'], optional: ['chatluna_storage', 'ai'] }

export type ReadConfig = Config & { signal?: AbortSignal }
