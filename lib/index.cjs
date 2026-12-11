var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  Config: () => Config,
  DEFAULT_COMMENT_IMAGE_PROMPT: () => DEFAULT_COMMENT_IMAGE_PROMPT,
  apply: () => apply,
  inject: () => inject,
  name: () => name,
  usage: () => usage
});
module.exports = __toCommonJS(index_exports);
var import_tools = require("@langchain/core/tools");
var import_messages2 = require("@langchain/core/messages");
var import_koishi3 = require("koishi");
var import_schema = require("koishi-plugin-chatluna/utils/schema");
var import_zod = require("zod");

// src/cache.ts
var import_node_crypto = __toESM(require("node:crypto"), 1);
var import_promises = __toESM(require("node:fs/promises"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var import_koishi2 = require("koishi");

// src/comment-image.ts
var import_messages = require("@langchain/core/messages");
var import_types = require("koishi-plugin-chatluna/llm-core/platform/types");
var import_string = require("koishi-plugin-chatluna/utils/string");

// src/config.ts
var import_koishi = require("koishi");

// src/utils/video-confirm.ts
var DEFAULT_VIDEO_CONFIRM_THRESHOLD_SECONDS = 10 * 60;
function resolveVideoConfirmThresholdSeconds(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.floor(value) : DEFAULT_VIDEO_CONFIRM_THRESHOLD_SECONDS;
}
__name(resolveVideoConfirmThresholdSeconds, "resolveVideoConfirmThresholdSeconds");
function needsVideoConfirmation(hasVideo, durationSec, policy) {
  if (!hasVideo) {
    return false;
  }
  if (policy.videoConfirmMode === "never") {
    return false;
  }
  if (policy.videoConfirmMode === "always") {
    return true;
  }
  const threshold = resolveVideoConfirmThresholdSeconds(policy.videoConfirmThresholdSeconds);
  return Number.isFinite(durationSec) && durationSec > threshold;
}
__name(needsVideoConfirmation, "needsVideoConfirmation");
function getResultVideoInfo(result) {
  const extra = result.extra;
  const rawDuration = Number(extra?.["durationSec"] || 0);
  const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
  const videoDeferred = Boolean(extra?.["videoDeferred"]);
  const hasVideo = videoDeferred || Boolean(extra?.["hasVideo"]) || result.videos.length > 0 || result.platform === "bilibili" && durationSec > 0;
  return {
    hasVideo,
    durationSec,
    videoDeferred
  };
}
__name(getResultVideoInfo, "getResultVideoInfo");
function formatDuration(totalSeconds) {
  const sec = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const h2 = Math.floor(sec / 3600);
  const m = Math.floor(sec % 3600 / 60);
  const s = sec % 60;
  return `${String(h2).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
__name(formatDuration, "formatDuration");
function formatThreshold(totalSeconds) {
  const sec = Math.max(1, Math.floor(totalSeconds));
  if (sec % 60 === 0) {
    return `${sec / 60} 分钟`;
  }
  if (sec > 60) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m} 分 ${s} 秒`;
  }
  return `${sec} 秒`;
}
__name(formatThreshold, "formatThreshold");
function buildVideoConfirmationNotice(toolName, durationSec, policy) {
  if (policy.videoConfirmMode === "always") {
    const durationPart = durationSec > 0 ? `（视频时长 ${formatDuration(durationSec)}）` : "";
    return `当前配置要求加载视频前进行二次确认${durationPart}，本次仅返回元信息与封面，未加载视频内容。请先根据标题、简介/正文、封面等信息判断是否需要观看；若确认需要观看视频实际内容，请携带 confirmVideo: true 重新调用 ${toolName} 工具。`;
  }
  const threshold = resolveVideoConfirmThresholdSeconds(policy.videoConfirmThresholdSeconds);
  return `该视频时长为 ${formatDuration(durationSec)}，超过自动加载阈值（${formatThreshold(threshold)}），本次仅返回元信息与封面，未加载视频内容。请先根据标题、简介/正文、封面等信息判断是否需要观看；若确认需要观看视频实际内容，请携带 confirmVideo: true 重新调用 ${toolName} 工具。`;
}
__name(buildVideoConfirmationNotice, "buildVideoConfirmationNotice");

// src/config.ts
var DEFAULT_COMMENT_IMAGE_PROMPT = "你是一个AI图像描述引擎。请结合图片本身与附带的评论文字，对输入的评论区图片给出30-120字的内容描述。描述应以图片本身为主，只在评论文字确实有助于理解时再引用评论文字。你不应评判或提及时间（若存在）的真实性，你的任务仅仅是描述其本身。";
var Config = import_koishi.Schema.intersect([
  import_koishi.Schema.object({
    timeoutSeconds: import_koishi.Schema.number().default(15).description("网络请求超时（秒）"),
    mediaDownloadConcurrency: import_koishi.Schema.number().min(1).max(20).default(6).description("媒体下载并发数"),
    debug: import_koishi.Schema.boolean().default(false).description("输出调试日志")
  }).description("基础设置"),
  import_koishi.Schema.object({
    tool: import_koishi.Schema.intersect([
      import_koishi.Schema.object({
        enabled: import_koishi.Schema.boolean().default(true).description("注册 ChatLuna 工具"),
        name: import_koishi.Schema.string().default("read_social_media").description("工具名称"),
        description: import_koishi.Schema.string().default("读取哔哩哔哩或小红书链接，返回结构化信息与媒体资源链接").description("工具描述"),
        videoConfirmMode: import_koishi.Schema.union([
          import_koishi.Schema.const("duration").description("超过时长阈值时需二次确认（默认）"),
          import_koishi.Schema.const("always").description("所有视频均需二次确认"),
          import_koishi.Schema.const("never").description("始终自动加载，不需要二次确认")
        ]).default("duration").description("视频二次确认策略（触发确认时仅先返回元信息与封面，待模型携带 `confirmVideo: true` 重新调用后再加载视频）")
      }).description("工具设置"),
      import_koishi.Schema.union([
        import_koishi.Schema.object({
          videoConfirmMode: import_koishi.Schema.const("always").required()
        }),
        import_koishi.Schema.object({
          videoConfirmMode: import_koishi.Schema.const("never").required()
        }),
        import_koishi.Schema.object({
          videoConfirmMode: import_koishi.Schema.const("duration"),
          videoConfirmThresholdSeconds: import_koishi.Schema.number().min(1).step(1).default(DEFAULT_VIDEO_CONFIRM_THRESHOLD_SECONDS).description("触发二次确认的视频时长阈值（秒，默认 600 即 10 分钟；超过该时长的视频需模型二次确认后加载）")
        })
      ])
    ])
  }),
  import_koishi.Schema.object({
    cache: import_koishi.Schema.object({
      enabled: import_koishi.Schema.boolean().default(true).description("启用读取缓存"),
      ttlSeconds: import_koishi.Schema.number().default(24 * 60 * 60).min(60).description("缓存有效期（秒）"),
      cacheMedia: import_koishi.Schema.boolean().default(true).description("缓存媒体文件到 `chatluna-storage-service`（需要安装并启用 `koishi-plugin-chatluna-storage-service`）"),
      maxMediaMB: import_koishi.Schema.number().min(1).max(100).default(20).description("单个媒体下载上限（MB，按 Base64 URL 编码后大小计算）")
    }).description("缓存设置")
  }),
  import_koishi.Schema.object({
    xiaohongshu: import_koishi.Schema.object({
      enabled: import_koishi.Schema.boolean().default(true).description("启用小红书解析"),
      userAgent: import_koishi.Schema.string().default("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36").description("抓取页面使用的 User-Agent"),
      maxRetries: import_koishi.Schema.number().default(3).min(1).max(6).description("抓取重试次数"),
      maxImages: import_koishi.Schema.number().default(10).min(1).max(40).description("最多返回图片数量")
    }).description("小红书设置"),
    bilibili: import_koishi.Schema.object({
      enabled: import_koishi.Schema.boolean().default(true).description("启用 B 站解析"),
      parseComments: import_koishi.Schema.boolean().default(false).description("启用后解析 B 站评论区热评前 N 条，并在有置顶时额外输出 `pinnedComment` 字段"),
      commentsCount: import_koishi.Schema.number().default(5).min(1).max(20).description("B 站热评解析条数"),
      videoQuality: import_koishi.Schema.union([
        import_koishi.Schema.const(360).description("360P（默认）"),
        import_koishi.Schema.const(480).description("480P（仅回退 DASH 时生效，直出 MP4 时回落 360P）"),
        import_koishi.Schema.const(720).description("720P（直出 MP4 超体积上限时自动降为 360P）")
      ]).default(360).description("视频清晰度（默认优先直出单段 MP4；过大可能导致超出请求中内联文件的大小限制）"),
      audioQuality: import_koishi.Schema.union([
        import_koishi.Schema.const(64).description("64K（默认）"),
        import_koishi.Schema.const(132).description("132K"),
        import_koishi.Schema.const(192).description("192K")
      ]).default(64).description("音频码率（仅回退 DASH 音视频分离流时生效，过大可能导致超出请求中内联文件的大小限制）"),
      maxDescLength: import_koishi.Schema.number().default(500).min(20).max(1e3).description("简介最长字符数"),
      mergeAudio: import_koishi.Schema.boolean().default(true).description("回退到 DASH 音视频分离流时合并视频和音频（需要安装并启用 `koishi-plugin-ffmpeg-path`）"),
      describeCommentImages: import_koishi.Schema.boolean().default(true).description("为评论区图像生成文本描述")
    }).description("B 站设置")
  }),
  import_koishi.Schema.object({
    commentImageService: import_koishi.Schema.object({
      model: import_koishi.Schema.dynamic("model").default("无").description("用于评论区图像描述的多模态模型"),
      prompt: import_koishi.Schema.string().role("textarea").default(DEFAULT_COMMENT_IMAGE_PROMPT).description("评论区图像描述提示词"),
      taskConcurrency: import_koishi.Schema.number().min(1).max(20).default(20).description("评论区图像描述并发数")
    }).description("评论区图像描述服务")
  })
]);
var name = "chatluna-social-media-reader";
var usage = `## chatluna-social-media-reader
为 ChatLuna 提供哔哩哔哩与小红书链接读取工具，返回标题、作者、正文与媒体资源链接。

### 能力
- 哔哩哔哩：支持 \`bilibili.com\`、\`b23.tv\` 等短链，输出标签与简介，可选解析热评与置顶评论，并为评论区图片生成描述。
- 小红书：支持 \`xiaohongshu.com\`、\`xhslink.com\`，输出标题、作者、正文、图片与视频。
- 分享卡片：消息中的 B 站、小红书分享卡片会被转成“标题 + 链接”的文字，供模型决定是否读取。
- 长视频二次确认：默认超过 10 分钟的视频先返回元信息与封面，待模型携带 \`confirmVideo: true\` 确认后再加载视频（可在工具设置中调整策略与阈值）。

### 依赖
- 必需：\`koishi-plugin-ffmpeg-path\` 提供的 \`ffmpeg\` 服务，以及 \`database\`、\`http\` 服务。
- 可选：\`koishi-plugin-chatluna-storage-service\`，用于缓存图片、视频、音频，并在回退 DASH 流时合并 B 站音视频。
- 可选：\`koishi-plugin-chatluna-multimodal-service\`，提供 \`read_files\` 工具，让模型读取视频、音频或图片的实际内容。
- 为评论区图片生成描述时，需要在“评论区图像描述服务”中选择支持图片输入的模型。

### 使用声明
- 本插件仅供学习、研究与合规开发使用。
- 使用者应自行遵守各社交媒体平台的用户协议与 robots.txt 规定。
- 请勿将本插件用于任何违法、违规、侵犯版权或违反平台规则的行为，因不当使用产生的任何后果由使用者自行承担。`;
var inject = {
  required: ["chatluna", "http", "database", "ffmpeg"],
  optional: ["chatluna_storage"]
};

// src/comment-image.ts
function toMarkdownImage(text, url) {
  return `![${text.trim() || "Image"}](${url})`;
}
__name(toMarkdownImage, "toMarkdownImage");
async function describeCommentImages(ctx, cfg, items) {
  const out = /* @__PURE__ */ new Map();
  if (!cfg.bilibili.describeCommentImages || !items.length) {
    return out;
  }
  if (!cfg.commentImageService.model || cfg.commentImageService.model === "无") {
    return out;
  }
  const ref = await ctx.chatluna.createChatModel(cfg.commentImageService.model);
  if (!ref.value) {
    return out;
  }
  if (!ref.value.modelInfo.capabilities.includes(import_types.ModelCapabilities.ImageInput)) {
    return out;
  }
  const list = [...new Map(items.map((item) => [`${item.url}
${item.text}`, item])).values()];
  let idx = 0;
  await Promise.all(
    Array.from({ length: Math.min(cfg.commentImageService.taskConcurrency, list.length) }, async () => {
      while (idx < list.length) {
        const item = list[idx];
        idx += 1;
        try {
          const data = await ctx.http.get(item.url, {
            responseType: "arraybuffer",
            timeout: cfg.timeoutSeconds * 1e3,
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            }
          });
          const buf = Buffer.from(data);
          const mime = (0, import_string.getImageType)(buf) || "image/jpeg";
          const msg = await ref.value.invoke([
            new import_messages.HumanMessage({
              content: [
                {
                  type: "text",
                  text: `${cfg.commentImageService.prompt || DEFAULT_COMMENT_IMAGE_PROMPT}

该图片所属评论文字：${item.text || "（无）"}`
                },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${mime};base64,${buf.toString("base64")}`
                  }
                }
              ]
            })
          ]);
          const text = (0, import_string.getMessageContent)(msg.content).trim();
          if (text) {
            out.set(item.url, text);
          }
        } catch {
        }
      }
    })
  );
  return out;
}
__name(describeCommentImages, "describeCommentImages");

// src/cache.ts
var TABLE = "chatluna_social_media_cache";
var MIN_REUSE_TTL_MS = 6e4;
var CacheService = class {
  constructor(ctx, cfg) {
    this.ctx = ctx;
    this.cfg = cfg;
  }
  static {
    __name(this, "CacheService");
  }
  warnedStorageUnavailable = false;
  async init() {
    this.ctx.database.extend(
      TABLE,
      {
        key: { type: "string", length: 64 },
        createdAt: "timestamp",
        expiresAt: "timestamp",
        result: "text",
        cached: "text"
      },
      { primary: "key" }
    );
    if (!this.cfg.cache.enabled) return;
    await this.cleanupExpired();
    this.ctx.setInterval(() => this.cleanupExpired(), import_koishi2.Time.minute * 10);
  }
  createKey(req) {
    return import_node_crypto.default.createHash("sha1").update(JSON.stringify(req)).digest("hex");
  }
  async get(key) {
    if (!this.cfg.cache.enabled) return null;
    const rows = await this.ctx.database.get(TABLE, { key });
    if (!rows.length) return null;
    const row = rows[0];
    if (Date.now() > row.expiresAt.getTime()) {
      this.debug("缓存过期，删除记录", { key });
      await this.ctx.database.remove(TABLE, { key });
      return null;
    }
    try {
      return this.decode(row);
    } catch {
      this.debug("缓存记录反序列化失败，删除记录", { key });
      await this.ctx.database.remove(TABLE, { key });
      return null;
    }
  }
  async set(key, result, mergeAudio, previous, extraKeys) {
    const cached = {
      images: [],
      commentImages: [],
      videos: [],
      audios: [],
      mergedVideo: ""
    };
    let reusedPreviousMedia = false;
    let mediaComplete = true;
    if (this.cfg.cache.cacheMedia && this.hasStorageService()) {
      const canReusePrevious = Boolean(
        previous && Number.isFinite(previous.expiresAt) && previous.expiresAt - Date.now() > MIN_REUSE_TTL_MS
      );
      const prevImages = canReusePrevious ? new Map((previous?.cached.images || []).map((item) => [item.source, item])) : void 0;
      const prevCommentImages = canReusePrevious ? new Map((previous?.cached.commentImages || []).map((item) => [item.source, item])) : void 0;
      const imageResult = await this.downloadMany(result.images, "image", prevImages);
      cached.images = imageResult.items;
      if (imageResult.reused) reusedPreviousMedia = true;
      const commentImageResult = await this.downloadMany(
        extractBilibiliCommentImageUrls(result),
        "comment-image",
        prevCommentImages
      );
      cached.commentImages = commentImageResult.items;
      if (commentImageResult.reused) reusedPreviousMedia = true;
      if (cached.commentImages.length) {
        const needDescribe = new Set(
          cached.commentImages.filter((item) => !item.description).map((item) => item.source)
        );
        if (needDescribe.size) {
          const targets = extractBilibiliCommentImages(result).filter((item) => needDescribe.has(item.url));
          const descs = await describeCommentImages(
            this.ctx,
            this.cfg,
            targets
          );
          cached.commentImages = cached.commentImages.map((item) => ({
            ...item,
            description: item.description || descs.get(item.source) || ""
          }));
        }
      }
      if (mergeAudio && result.platform === "bilibili" && result.videos[0] && result.audios[0]) {
        const merged = await this.mergeFromSources(
          result.videos[0],
          result.audios[0]
        );
        if (merged) {
          cached.mergedVideo = merged;
        } else {
          cached.videos = (await this.downloadMany(result.videos, "video")).items;
          cached.audios = (await this.downloadMany(result.audios, "audio")).items;
        }
      } else {
        cached.videos = (await this.downloadMany(result.videos, "video")).items;
        cached.audios = (await this.downloadMany(result.audios, "audio")).items;
      }
      mediaComplete = this.isMediaCacheComplete(result, cached, mergeAudio);
      if (!mediaComplete) {
        this.ctx.logger(name).warn("媒体缓存不完整，已跳过写入缓存。");
      }
    } else if (this.cfg.cache.cacheMedia && !this.warnedStorageUnavailable) {
      this.warnedStorageUnavailable = true;
      this.ctx.logger(name).warn("未检测到 chatluna-storage-service，媒体将仅返回原始链接，不做存储缓存。");
      throw new Error("未检测到 chatluna-storage-service，媒体缓存失败。");
    } else if (this.cfg.cache.cacheMedia) {
      throw new Error("未检测到 chatluna-storage-service，媒体缓存失败。");
    }
    const now = Date.now();
    const freshExpiresAt = now + this.cfg.cache.ttlSeconds * 1e3;
    const expiresAt = reusedPreviousMedia && previous && Number.isFinite(previous.expiresAt) ? Math.min(freshExpiresAt, previous.expiresAt) : freshExpiresAt;
    const compact = compactResult(result);
    const record = {
      key,
      createdAt: now,
      expiresAt,
      result: compact,
      cached
    };
    if (mediaComplete && expiresAt > Date.now()) {
      const keys = Array.from(new Set([key, ...extraKeys || []].filter(Boolean)));
      const rows = keys.map((k) => this.encode({ ...record, key: k }));
      try {
        await this.ctx.database.upsert(TABLE, rows, ["key"]);
      } catch (err) {
        this.ctx.logger(name).warn(
          `缓存写入失败，保留本次已下载媒体：${err instanceof Error ? err.message : String(err)}`
        );
        this.debug("缓存写入失败详情", err);
      }
    }
    return record;
  }
  async cleanupExpired() {
    this.debug("开始清理过期缓存");
    await this.ctx.database.remove(TABLE, {
      expiresAt: { $lt: /* @__PURE__ */ new Date() }
    });
  }
  encode(record) {
    return {
      key: record.key,
      createdAt: new Date(record.createdAt),
      expiresAt: new Date(record.expiresAt),
      result: JSON.stringify(record.result),
      cached: JSON.stringify(record.cached)
    };
  }
  decode(row) {
    const parsedCached = JSON.parse(row.cached);
    return {
      key: row.key,
      createdAt: row.createdAt.getTime(),
      expiresAt: row.expiresAt.getTime(),
      result: JSON.parse(row.result),
      cached: {
        images: Array.isArray(parsedCached.images) ? parsedCached.images : [],
        commentImages: Array.isArray(parsedCached.commentImages) ? parsedCached.commentImages.map((item) => ({
          ...item,
          description: typeof item.description === "string" ? item.description : ""
        })) : [],
        videos: Array.isArray(parsedCached.videos) ? parsedCached.videos : [],
        audios: Array.isArray(parsedCached.audios) ? parsedCached.audios : [],
        mergedVideo: typeof parsedCached.mergedVideo === "string" ? parsedCached.mergedVideo : ""
      }
    };
  }
  async downloadMany(urls, kind, reuse) {
    const out = Array.from({ length: urls.length }, () => null);
    let index = 0;
    let reused = false;
    const concurrency = Math.min(this.cfg.mediaDownloadConcurrency, urls.length);
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (index < urls.length) {
          const current = index;
          index += 1;
          const url = urls[current];
          const existing = reuse?.get(url);
          if (existing) {
            out[current] = existing;
            reused = true;
            continue;
          }
          if (kind === "image" && isXhsWebImage(url) && !url.includes("!nd_dft_wlteh_jpg_3")) {
            continue;
          }
          try {
            const item = await this.download(url, `${kind}-${current + 1}`);
            if (item) out[current] = item;
          } catch (err) {
            this.ctx.logger(name).warn(String(err));
          }
        }
      })
    );
    return {
      items: out.filter((item) => item !== null),
      reused
    };
  }
  async download(url, base) {
    if (!this.hasStorageService()) return null;
    const payload = await this.fetchWithinLimit(url, `cache-${base}`);
    if (!payload) return null;
    const ext = guessExt(url, payload.contentType);
    const mimeType = normalizeMediaMimeType(payload.contentType, ext);
    const file = await this.ctx.chatluna_storage.createTempFile(
      payload.buffer,
      `${base}${ext}`,
      this.ttlHours(),
      mimeType || void 0
    );
    return {
      source: url,
      stored: file.url,
      size: payload.buffer.length
    };
  }
  async fetchWithinLimit(url, tag = "media") {
    const ac = new AbortController();
    const start = Date.now();
    const timer = setTimeout(
      () => ac.abort(),
      this.cfg.timeoutSeconds * 1e3
    );
    try {
      const maxEncoded = this.cfg.cache.maxMediaMB * 1024 * 1024;
      const maxRaw = Math.floor(maxEncoded * 3 / 4);
      const downloadFirst = isXhsWebImage(url);
      let probed = 0;
      if (!downloadFirst) {
        try {
          const head = await fetch(url, {
            method: "HEAD",
            signal: ac.signal,
            headers: {
              referer: "https://www.bilibili.com/",
              "user-agent": this.cfg.xiaohongshu.userAgent
            }
          });
          probed = Number(head.headers.get("content-length") || 0);
          await head.body?.cancel().catch(() => {
          });
        } catch {
          probed = 0;
        }
        if (!Number.isFinite(probed) || probed <= 0) {
          try {
            const probe = await fetch(url, {
              method: "GET",
              signal: ac.signal,
              headers: {
                referer: "https://www.bilibili.com/",
                "user-agent": this.cfg.xiaohongshu.userAgent,
                range: "bytes=0-0"
              }
            });
            const contentRange = probe.headers.get("content-range") || "";
            const total = contentRange.split("/").pop() || "";
            probed = Number(total || 0);
            await probe.body?.cancel().catch(() => {
            });
          } catch {
            probed = 0;
          }
        }
      }
      if (probed > maxRaw) {
        this.debug("媒体下载已跳过（探测大小不合法或超限）", {
          url,
          probed,
          maxRaw
        });
        return null;
      }
      const res = await fetch(url, {
        signal: ac.signal,
        headers: {
          referer: "https://www.bilibili.com/",
          "user-agent": this.cfg.xiaohongshu.userAgent
        }
      });
      if (!res.ok) {
        const host = getHost(url);
        await res.body?.cancel();
        this.ctx.logger(name).warn(
          `媒体下载失败(${tag})：HTTP ${res.status}${host ? ` (${host})` : ""}`
        );
        this.debug("媒体下载响应异常", {
          tag,
          host,
          status: res.status,
          costMs: Date.now() - start,
          url
        });
        return null;
      }
      const len = Number(res.headers.get("content-length") || 0);
      if (len > maxRaw) {
        await res.body?.cancel();
        this.debug("媒体下载已跳过（响应头大小超限）", {
          url,
          len,
          maxRaw
        });
        return null;
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length > maxRaw) {
        this.debug("媒体下载已跳过（实际大小超限）", {
          url,
          size: buffer.length,
          maxRaw
        });
        return null;
      }
      this.debug("媒体下载成功并准备入库存储", {
        url,
        size: buffer.length
      });
      return {
        buffer,
        contentType: res.headers.get("content-type") || ""
      };
    } catch (err) {
      const host = getHost(url);
      this.ctx.logger(name).warn(
        `媒体下载失败(${tag})：${err instanceof Error ? err.message : String(err)}`
      );
      this.debug("媒体下载失败详情", {
        tag,
        host,
        timeoutSeconds: this.cfg.timeoutSeconds,
        costMs: Date.now() - start,
        err: String(err),
        url
      });
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  ttlHours() {
    return Math.max(1, Math.ceil(this.cfg.cache.ttlSeconds / 3600));
  }
  async mergeFromSources(videoUrl, audioUrl) {
    if (!this.hasStorageService()) return "";
    try {
      const video = await this.fetchWithinLimit(videoUrl, "merge-video");
      if (!video) return "";
      const audio = await this.fetchWithinLimit(audioUrl, "merge-audio");
      if (!audio) return "";
      const merged = await this.mergeMp4(video.buffer, audio.buffer);
      if (!merged) return "";
      const temp = await this.ctx.chatluna_storage.createTempFile(
        merged,
        "merged.mp4",
        this.ttlHours(),
        "video/mp4"
      );
      return temp.url;
    } catch (err) {
      this.ctx.logger(name).warn(
        `媒体合并失败：${err instanceof Error ? err.message : String(err)}`
      );
      this.debug("媒体合并失败详情", { videoUrl, audioUrl, err: String(err) });
      return "";
    }
  }
  hasStorageService() {
    return typeof this.ctx.chatluna_storage?.createTempFile === "function";
  }
  isMediaCacheComplete(result, cached, mergeAudio) {
    const hasAllSources = /* @__PURE__ */ __name((sources, items) => {
      if (!sources.length) return true;
      const got = new Set(items.map((item) => item.source));
      return sources.every((url) => got.has(url));
    }, "hasAllSources");
    if (!hasAllSources(result.images, cached.images)) {
      return false;
    }
    const needMerged = Boolean(
      mergeAudio && result.platform === "bilibili" && result.videos[0] && result.audios[0]
    );
    if (needMerged) {
      if (cached.mergedVideo) {
        return true;
      }
      return hasAllSources(result.videos, cached.videos) && hasAllSources(result.audios, cached.audios);
    }
    return hasAllSources(result.videos, cached.videos) && hasAllSources(result.audios, cached.audios);
  }
  async mergeMp4(video, audio) {
    const tmp = await import_promises.default.mkdtemp(import_node_path.default.join(import_node_os.default.tmpdir(), "chatluna-smr-"));
    const videoFile = import_node_path.default.join(tmp, "video.mp4");
    const audioFile = import_node_path.default.join(tmp, "audio.m4a");
    const outFile = import_node_path.default.join(tmp, "merged.mp4");
    try {
      await import_promises.default.writeFile(videoFile, video);
      await import_promises.default.writeFile(audioFile, audio);
      await this.ctx.ffmpeg.builder().input(videoFile).input(audioFile).outputOption("-c:v", "copy", "-c:a", "aac", "-shortest").run("file", outFile);
      return await import_promises.default.readFile(outFile);
    } catch {
      this.debug("FFmpeg 合并失败");
      return null;
    } finally {
      await import_promises.default.rm(tmp, { recursive: true, force: true });
    }
  }
  debug(message, payload) {
    if (!this.cfg.debug) return;
    if (payload == null) {
      this.ctx.logger(name).debug(message);
      return;
    }
    this.ctx.logger(name).debug(message, payload);
  }
};
function compactResult(result) {
  return {
    platform: result.platform,
    title: result.title,
    content: result.content,
    cover: result.cover,
    author: result.author,
    url: result.url,
    images: result.images,
    videos: result.videos,
    audios: result.audios,
    extra: result.extra
  };
}
__name(compactResult, "compactResult");
function extractBilibiliCommentImages(result) {
  if (result.platform !== "bilibili" || !result.extra || typeof result.extra !== "object") {
    return [];
  }
  const extra = result.extra;
  const out = [];
  const pushImages = /* @__PURE__ */ __name((entry) => {
    if (!entry || typeof entry !== "object") {
      return;
    }
    const item = entry;
    const text = String(item.content || "");
    const images = item.images;
    if (!Array.isArray(images)) {
      return;
    }
    for (const image of images) {
      if (typeof image === "string" && image) {
        out.push({ url: image, text });
      }
    }
  }, "pushImages");
  pushImages(extra.pinnedComment);
  if (Array.isArray(extra.hotComments)) {
    for (const item of extra.hotComments) {
      pushImages(item);
    }
  }
  return [...new Map(out.map((item) => [item.url, item])).values()];
}
__name(extractBilibiliCommentImages, "extractBilibiliCommentImages");
function extractBilibiliCommentImageUrls(result) {
  if (result.platform !== "bilibili" || !result.extra || typeof result.extra !== "object") {
    return [];
  }
  const extra = result.extra;
  const out = [];
  const pushImages = /* @__PURE__ */ __name((entry) => {
    if (!entry || typeof entry !== "object") {
      return;
    }
    const images = entry.images;
    if (!Array.isArray(images)) {
      return;
    }
    for (const image of images) {
      if (typeof image === "string" && image) {
        out.push(image);
      }
    }
  }, "pushImages");
  pushImages(extra.pinnedComment);
  if (Array.isArray(extra.hotComments)) {
    for (const item of extra.hotComments) {
      pushImages(item);
    }
  }
  return Array.from(new Set(out));
}
__name(extractBilibiliCommentImageUrls, "extractBilibiliCommentImageUrls");
function guessExt(url, ct) {
  const pathname = (() => {
    try {
      return new URL(url).pathname;
    } catch {
      return "";
    }
  })();
  const fromPath = import_node_path.default.extname(pathname);
  if (fromPath) return fromPath;
  if (ct.includes("image/jpeg")) return ".jpg";
  if (ct.includes("image/png")) return ".png";
  if (ct.includes("image/webp")) return ".webp";
  if (ct.includes("video/mp4")) return ".mp4";
  if (ct.includes("audio/mp4")) return ".m4a";
  if (ct.includes("audio/mpeg")) return ".mp3";
  return ".bin";
}
__name(guessExt, "guessExt");
function normalizeMediaMimeType(contentType, ext) {
  const normalized = contentType.split(";")[0].trim().toLowerCase();
  if (normalized && normalized !== "application/octet-stream" && normalized !== "binary/octet-stream") {
    return normalized;
  }
  switch (ext.toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".avif":
      return "image/avif";
    case ".mp4":
      return "video/mp4";
    case ".m4a":
      return "audio/mp4";
    case ".mp3":
      return "audio/mpeg";
    case ".wav":
      return "audio/wav";
    default:
      return normalized;
  }
}
__name(normalizeMediaMimeType, "normalizeMediaMimeType");
function getHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}
__name(getHost, "getHost");
function isXhsWebImage(url) {
  return url.includes("xhscdn.com") && url.includes("sns-webpic");
}
__name(isXhsWebImage, "isXhsWebImage");

// src/utils/url.ts
var DOMAINS = {
  bilibili: ["bilibili.com", "b23.tv", "bili22.cn", "bili23.cn", "bili33.cn", "bili2233.cn"],
  xiaohongshu: ["xiaohongshu.com", "xhslink.com", "www.rednote.com"]
};
var BILIBILI_SHORT_DOMAINS = [
  "b23.tv",
  "bili22.cn",
  "bili23.cn",
  "bili33.cn",
  "bili2233.cn"
];
var XIAOHONGSHU_SHORT_DOMAINS = ["xhslink.com"];
var DEFAULT_REDIRECT_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
var BVID_SEGMENT_RE = /^BV[0-9a-zA-Z]{10}$/i;
var AVID_SEGMENT_RE = /^av(\d+)$/i;
var BVID_BOUNDED_RE = /(?:^|[^a-zA-Z0-9])(BV[0-9a-zA-Z]{10})(?=$|[^a-zA-Z0-9])/i;
var AVID_BOUNDED_RE = /(?:^|[^a-zA-Z0-9])av(\d+)(?=$|[^a-zA-Z0-9])/i;
function allowed(url, hosts) {
  const hostname = url.hostname.toLowerCase();
  return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password && !url.port && hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}
__name(allowed, "allowed");
function normalizeInputUrl(raw) {
  const match = raw.match(/https?:\/\/[^\s]+/i);
  const text = match ? match[0] : raw;
  const value = text.trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.toString();
  } catch {
    return "";
  }
}
__name(normalizeInputUrl, "normalizeInputUrl");
function detectPlatform(url) {
  try {
    const parsed = new URL(url);
    if (allowed(parsed, DOMAINS.xiaohongshu)) {
      return "xiaohongshu";
    }
    if (allowed(parsed, DOMAINS.bilibili)) {
      return "bilibili";
    }
    return null;
  } catch {
    return null;
  }
}
__name(detectPlatform, "detectPlatform");
function isBilibiliShortUrl(input) {
  try {
    return allowed(new URL(input), BILIBILI_SHORT_DOMAINS);
  } catch {
    return false;
  }
}
__name(isBilibiliShortUrl, "isBilibiliShortUrl");
function isXiaohongshuShortUrl(input) {
  try {
    return allowed(new URL(input), XIAOHONGSHU_SHORT_DOMAINS);
  } catch {
    return false;
  }
}
__name(isXiaohongshuShortUrl, "isXiaohongshuShortUrl");
function isShortUrl(input, platform) {
  return platform === "bilibili" ? isBilibiliShortUrl(input) : isXiaohongshuShortUrl(input);
}
__name(isShortUrl, "isShortUrl");
function normalizeBvid(value) {
  const text = value.trim();
  const exact = text.match(/^bv([0-9a-zA-Z]{10})$/i);
  if (exact) return `BV${exact[1]}`;
  return text;
}
__name(normalizeBvid, "normalizeBvid");
function extractBilibiliVideoId(input) {
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    const bvid = input.match(BVID_BOUNDED_RE)?.[1];
    if (bvid) return { type: "bv", value: normalizeBvid(bvid) };
    const avid = input.match(AVID_BOUNDED_RE)?.[1];
    if (avid) return { type: "av", value: avid };
    return null;
  }
  const queryBvid = parsed.searchParams.get("bvid")?.trim() || "";
  if (BVID_SEGMENT_RE.test(queryBvid)) {
    return { type: "bv", value: normalizeBvid(queryBvid) };
  }
  const queryAid = parsed.searchParams.get("aid")?.trim() || "";
  if (/^\d+$/.test(queryAid)) {
    return { type: "av", value: queryAid };
  }
  let pathname = parsed.pathname || "";
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
  }
  const segments = pathname.split("/").filter(Boolean);
  if (isBilibiliShortUrl(input)) {
    const candidate = segments.length === 1 ? segments[0] : segments.length === 2 && segments[0].toLowerCase() === "video" ? segments[1] : "";
    if (BVID_SEGMENT_RE.test(candidate)) {
      return { type: "bv", value: normalizeBvid(candidate) };
    }
    const avMatch = candidate.match(AVID_SEGMENT_RE);
    if (avMatch?.[1]) {
      return { type: "av", value: avMatch[1] };
    }
    return null;
  }
  const stripHtml = /* @__PURE__ */ __name((seg) => seg.replace(/\.html?$/i, ""), "stripHtml");
  const videoIdx = segments.findIndex((seg) => seg.toLowerCase() === "video");
  if (videoIdx >= 0 && segments[videoIdx + 1]) {
    const seg = stripHtml(segments[videoIdx + 1]);
    if (BVID_SEGMENT_RE.test(seg)) {
      return { type: "bv", value: normalizeBvid(seg) };
    }
    const avMatch = seg.match(AVID_SEGMENT_RE);
    if (avMatch?.[1]) {
      return { type: "av", value: avMatch[1] };
    }
  }
  for (const rawSeg of segments) {
    const seg = stripHtml(rawSeg);
    if (BVID_SEGMENT_RE.test(seg)) {
      return { type: "bv", value: normalizeBvid(seg) };
    }
    const avMatch = seg.match(AVID_SEGMENT_RE);
    if (avMatch?.[1]) {
      return { type: "av", value: avMatch[1] };
    }
  }
  return null;
}
__name(extractBilibiliVideoId, "extractBilibiliVideoId");
function hasBilibiliVideoId(input) {
  return extractBilibiliVideoId(input) !== null;
}
__name(hasBilibiliVideoId, "hasBilibiliVideoId");
function toCanonicalBilibiliUrl(input) {
  const videoId = extractBilibiliVideoId(input);
  if (!videoId) {
    return input;
  }
  let p = 1;
  try {
    const url = new URL(input);
    const qp = Number(url.searchParams.get("p") || 1);
    if (Number.isInteger(qp) && qp > 0) {
      p = qp;
    }
  } catch {
  }
  const slug = videoId.type === "bv" ? videoId.value : `av${videoId.value}`;
  return p > 1 ? `https://www.bilibili.com/video/${slug}?p=${p}` : `https://www.bilibili.com/video/${slug}`;
}
__name(toCanonicalBilibiliUrl, "toCanonicalBilibiliUrl");
function toCanonicalXiaohongshuUrl(input) {
  try {
    const url = new URL(input);
    const m = url.pathname.match(/\/(?:discovery\/item|explore)\/([0-9a-zA-Z]+)/);
    if (!m?.[1]) {
      return input;
    }
    const token = url.searchParams.get("xsec_token") || "";
    const canonical = new URL(`https://www.xiaohongshu.com/discovery/item/${m[1]}`);
    if (token) {
      canonical.searchParams.set("xsec_token", token);
      canonical.searchParams.set("xsec_source", "pc_user");
    }
    return canonical.toString();
  } catch {
    return input;
  }
}
__name(toCanonicalXiaohongshuUrl, "toCanonicalXiaohongshuUrl");
async function resolveRedirect(input, timeoutMs, userAgent) {
  const platform = detectPlatform(input);
  if (!platform) {
    throw new Error("不支持该平台链接。");
  }
  const hosts = DOMAINS[platform];
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    let url = new URL(input);
    for (let hop = 0; hop < 8; hop++) {
      if (!allowed(url, hosts)) {
        throw new Error("链接指向不支持的域名。");
      }
      const res = await fetch(url, {
        method: "GET",
        redirect: "manual",
        signal: ac.signal,
        headers: {
          "user-agent": userAgent || DEFAULT_REDIRECT_UA
        }
      });
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {
      });
      if (![301, 302, 303, 307, 308].includes(res.status) || !location) {
        return res.url || url.href;
      }
      url = new URL(location, url);
      if (!allowed(url, hosts)) {
        throw new Error("链接指向不支持的域名。");
      }
      if (!isShortUrl(url.href, platform)) {
        return url.href;
      }
    }
    throw new Error("链接重定向次数过多。");
  } catch (err) {
    if (err instanceof Error && (err.message === "链接指向不支持的域名。" || err.message === "链接重定向次数过多。")) {
      throw err;
    }
    throw new Error(`短链解析失败：${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer);
  }
}
__name(resolveRedirect, "resolveRedirect");

// src/card.ts
function extractCardItems(session, elements) {
  const payloads = collectCardPayloads(session, elements);
  const hits = /* @__PURE__ */ new Map();
  for (const payload of payloads) {
    const byJson = extractFromJson(payload);
    for (const item of byJson) {
      const normalized = normalizeInputUrl(item.url);
      if (!normalized) continue;
      const platform = detectPlatform(normalized);
      if (platform !== "bilibili" && platform !== "xiaohongshu") continue;
      if (!hits.has(normalized)) {
        hits.set(normalized, {
          platform,
          title: normalizeTitle(item.title),
          url: normalized
        });
      }
    }
    if (byJson.length) {
      continue;
    }
    const urls = extractUrls(payload);
    if (!urls.length) continue;
    const title = extractTitle(payload);
    if (!title) continue;
    for (const rawUrl of urls) {
      const normalized = normalizeInputUrl(rawUrl);
      if (!normalized) continue;
      const platform = detectPlatform(normalized);
      if (platform !== "bilibili" && platform !== "xiaohongshu") continue;
      if (!hits.has(normalized)) {
        hits.set(normalized, {
          platform,
          title,
          url: normalized
        });
      }
    }
  }
  return Array.from(hits.values());
}
__name(extractCardItems, "extractCardItems");
function formatCardText(item) {
  const platformText = item.platform === "bilibili" ? "哔哩哔哩" : "小红书";
  return `【${item.title}-${platformText}】
${item.url}`;
}
__name(formatCardText, "formatCardText");
function collectCardPayloads(session, elements) {
  const out = [];
  if (looksLikeCardPayload(session.content || "")) {
    out.push(session.content);
  }
  const quoteContent = session.quote && typeof session.quote === "object" && typeof session.quote["content"] === "string" ? session.quote["content"] : "";
  if (looksLikeCardPayload(quoteContent)) {
    out.push(quoteContent);
  }
  const walk = /* @__PURE__ */ __name((nodes) => {
    for (const node of nodes) {
      const attrs = node.attrs;
      const sourceFields = [
        attrs["data"],
        attrs["content"],
        attrs["raw"],
        attrs["json"],
        attrs["xml"],
        attrs["url"]
      ];
      for (const field of sourceFields) {
        if (typeof field === "string" && looksLikeCardPayload(field)) {
          out.push(field);
        }
      }
      if (node.children?.length) {
        walk(node.children);
      }
    }
  }, "walk");
  walk(elements);
  const quoteElements = session.quote && typeof session.quote === "object" && Array.isArray(session.quote["elements"]) ? session.quote["elements"] : [];
  if (quoteElements.length) {
    walk(quoteElements);
  }
  return out;
}
__name(collectCardPayloads, "collectCardPayloads");
function looksLikeCardPayload(text) {
  if (!text) return false;
  return text.includes("meta") || text.includes("<msg") || text.includes("<xml") || text.includes("news") || text.includes("b23.tv") || text.includes("xhslink.com") || text.includes("xiaohongshu.com") || text.includes("bilibili.com");
}
__name(looksLikeCardPayload, "looksLikeCardPayload");
function extractUrls(text) {
  const decoded = text.replace(/&amp;/g, "&").replace(/\\\//g, "/").replace(/\\u002F/gi, "/");
  const matches = decoded.match(/https?:\/\/[^\s"'<>]+/g) || [];
  return matches.map((item) => item.replace(/[),.;!?]+$/g, ""));
}
__name(extractUrls, "extractUrls");
function extractTitle(raw) {
  const xmlTitle = raw.match(/\btitle=["']([^"']{1,120})["']/i)?.[1] || raw.match(/<title>([^<]{1,120})<\/title>/i)?.[1] || raw.match(/\bbrief=["']([^"']{1,120})["']/i)?.[1];
  if (xmlTitle) {
    return normalizeTitle(xmlTitle);
  }
  const json = safeJsonParse(raw);
  if (!json) return "";
  const candidate = findTitleInObject(json);
  return normalizeTitle(candidate);
}
__name(extractTitle, "extractTitle");
function safeJsonParse(raw) {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}
__name(safeJsonParse, "safeJsonParse");
function extractFromJson(raw) {
  const json = safeJsonParse(raw);
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    return [];
  }
  const obj = json;
  const meta = obj.meta;
  const detail = meta?.detail_1;
  const news = meta?.news;
  const out = [];
  const push = /* @__PURE__ */ __name((title, url) => {
    if (typeof title !== "string" || typeof url !== "string") return;
    const t = normalizeTitle(title);
    const u = normalizeUrlText(url);
    if (!t || !u) return;
    out.push({ title: t, url: u });
  }, "push");
  push(
    detail?.desc ?? detail?.title ?? obj.prompt,
    detail?.qqdocurl ?? detail?.jumpUrl ?? detail?.url
  );
  push(news?.title ?? news?.desc ?? obj.prompt, news?.jumpUrl);
  if (!out.length) {
    const title = findTitleInObject(obj);
    const urls = extractUrls(raw);
    if (title && urls[0]) {
      out.push({ title, url: urls[0] });
    }
  }
  return out;
}
__name(extractFromJson, "extractFromJson");
function normalizeUrlText(url) {
  return url.replace(/&amp;/g, "&").replace(/\\\//g, "/").replace(/\\u002F/gi, "/").trim();
}
__name(normalizeUrlText, "normalizeUrlText");
function findTitleInObject(value) {
  if (value == null) return "";
  if (typeof value === "string") {
    if (value.startsWith("http")) return "";
    if (value.length < 2 || value.length > 120) return "";
    return value;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const title = findTitleInObject(item);
      if (title) return title;
    }
    return "";
  }
  if (typeof value !== "object") return "";
  const obj = value;
  const priority = [
    "title",
    "desc",
    "description",
    "brief",
    "prompt",
    "name"
  ];
  for (const key of priority) {
    const matchedKey = Object.keys(obj).find((k) => k.toLowerCase() === key);
    if (!matchedKey) continue;
    const title = findTitleInObject(obj[matchedKey]);
    if (title) return title;
  }
  for (const key of Object.keys(obj)) {
    const title = findTitleInObject(obj[key]);
    if (title) return title;
  }
  return "";
}
__name(findTitleInObject, "findTitleInObject");
function normalizeTitle(text) {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}
__name(normalizeTitle, "normalizeTitle");

// src/parsers/bilibili.ts
var import_node_crypto2 = __toESM(require("node:crypto"), 1);
async function parseBilibili(inputUrl, cfg, req, debug, confirmVideo = false) {
  const directId = extractBilibiliVideoId(inputUrl);
  const resolved = directId ? inputUrl : await resolveRedirect(inputUrl, cfg.timeoutSeconds * 1e3, cfg.xiaohongshu.userAgent);
  const videoId = directId || extractBilibiliVideoId(resolved);
  const page = extractPageNo(resolved) || extractPageNo(inputUrl) || 1;
  if (!videoId) {
    throw new Error("无法提取 B 站视频 ID。");
  }
  const detail = await fetchVideoDetail(videoId, page, cfg, debug);
  if (!detail.bvid || !detail.cid) {
    throw new Error("B 站视频信息不完整，缺少 bvid 或 cid。");
  }
  const requestedQuality = req.bilibiliVideoQuality || cfg.bilibili.videoQuality;
  const aq = req.bilibiliAudioQuality || cfg.bilibili.audioQuality;
  const audioId = aq === 192 ? 30280 : aq === 132 ? 30232 : 30216;
  const useMediaLimit = cfg.cache.enabled && (req.cacheMedia ?? cfg.cache.cacheMedia);
  const maxMediaMB = req.maxMediaMB || cfg.cache.maxMediaMB;
  const maxRawBytes = useMediaLimit && maxMediaMB > 0 ? Math.floor(maxMediaMB * 1024 * 1024 * 3 / 4) : 0;
  const commentsPromise = cfg.bilibili.parseComments ? fetchHotComments(detail.aid, cfg.bilibili.commentsCount, cfg, debug).catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    debug?.("B 站热评解析失败，已忽略", message);
    return {
      hotComments: [],
      pinnedComment: null
    };
  }) : Promise.resolve({
    hotComments: [],
    pinnedComment: null
  });
  const tagsPromise = fetchVideoTags(detail.bvid, detail.cid, cfg, debug).catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    debug?.("B 站标签解析失败，已忽略", message);
    return [];
  });
  const deferVideo = !confirmVideo && needsVideoConfirmation(
    true,
    detail.durationSec,
    cfg.tool
  );
  const streamPromise = deferVideo ? Promise.resolve({
    videoUrl: "",
    audioUrl: "",
    videoQuality: requestedQuality,
    videoCodecId: 0,
    streamMode: "mp4"
  }) : resolveBilibiliPlayStreams(
    detail.bvid,
    detail.cid,
    requestedQuality,
    audioId,
    maxRawBytes,
    cfg,
    debug
  );
  const [stream, comments, tags] = await Promise.all([streamPromise, commentsPromise, tagsPromise]);
  const finalUrl = page > 1 ? `https://www.bilibili.com/video/${detail.bvid}?p=${page}` : `https://www.bilibili.com/video/${detail.bvid}`;
  return {
    platform: "bilibili",
    title: detail.title,
    content: buildDescription(detail.description, cfg.bilibili.maxDescLength),
    cover: detail.cover,
    author: detail.owner,
    url: finalUrl,
    images: detail.cover ? [detail.cover] : [],
    videos: stream.videoUrl ? [stream.videoUrl] : [],
    audios: stream.audioUrl ? [stream.audioUrl] : [],
    extra: {
      bvid: detail.bvid,
      aid: detail.aid,
      cid: detail.cid,
      tags,
      durationSec: detail.durationSec,
      hasVideo: true,
      videoDeferred: deferVideo,
      videoQuality: stream.videoQuality,
      audioQuality: aq,
      videoCodecId: stream.videoCodecId,
      streamMode: stream.streamMode,
      page,
      engagement: {
        view: detail.stats.view,
        like: detail.stats.like,
        coin: detail.stats.coin,
        favorite: detail.stats.favorite,
        share: detail.stats.share,
        comment: detail.stats.comment
      },
      pinnedComment: comments.pinnedComment,
      hotComments: comments.hotComments
    }
  };
}
__name(parseBilibili, "parseBilibili");
async function fetchVideoDetail(videoId, page, cfg, debug) {
  const query = videoId.type === "bv" ? `bvid=${videoId.value}` : `aid=${videoId.value}`;
  const payload = await requestJson(
    `https://api.bilibili.com/x/web-interface/view?${query}`,
    cfg,
    debug,
    "video-detail"
  );
  if (Number(payload.code) !== 0 || !payload.data) {
    throw new Error(`B 站元数据获取失败：${payload.message || payload.code}`);
  }
  const data = payload.data;
  const pages = Array.isArray(data.pages) ? data.pages : [];
  const picked = pages[page - 1] || pages[0];
  return {
    bvid: String(data.bvid || ""),
    aid: String(data.aid || ""),
    cid: String(
      picked?.cid || data.cid || ""
    ),
    title: String(data.title || ""),
    description: String(data.desc || ""),
    owner: String(data.owner?.name || ""),
    cover: normalizeUrl(String(data.pic || "")),
    durationSec: Number(picked?.duration || data.duration || 0),
    stats: {
      view: Number(data.stat?.view || 0),
      like: Number(data.stat?.like || 0),
      coin: Number(data.stat?.coin || 0),
      favorite: Number(
        data.stat?.favorite || 0
      ),
      share: Number(data.stat?.share || 0),
      danmaku: Number(
        data.stat?.danmaku || 0
      ),
      comment: Number(data.stat?.reply || 0)
    }
  };
}
__name(fetchVideoDetail, "fetchVideoDetail");
async function fetchVideoTags(bvid, cid, cfg, debug) {
  const query = new URLSearchParams({ bvid });
  if (cid) {
    query.set("cid", cid);
  }
  const payload = await requestJson(
    `https://api.bilibili.com/x/web-interface/view/detail/tag?${query.toString()}`,
    cfg,
    debug,
    "video-tags"
  );
  if (Number(payload.code) !== 0) {
    throw new Error(`B 站标签获取失败：${payload.message || payload.code}`);
  }
  const data = Array.isArray(payload.data) ? payload.data : [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of data) {
    const name2 = String(item.tag_name || "").trim();
    if (!name2 || seen.has(name2)) {
      continue;
    }
    seen.add(name2);
    out.push({ name: name2 });
  }
  return out;
}
__name(fetchVideoTags, "fetchVideoTags");
function extractPageNo(input) {
  try {
    const url = new URL(input);
    const p = Number(url.searchParams.get("p") || 0);
    if (Number.isInteger(p) && p > 0) {
      return p;
    }
  } catch {
  }
  return 0;
}
__name(extractPageNo, "extractPageNo");
async function resolveBilibiliPlayStreams(bvid, cid, requestedQuality, audioId, maxRawBytes, cfg, debug) {
  const mp4Qn = requestedQuality === 720 ? 64 : 16;
  try {
    const mp4Play = await fetchPlayInfo(bvid, cid, mp4Qn, 1, cfg, debug);
    let mp4 = pickDirectMp4(mp4Play);
    let oversizedMp4 = null;
    if (mp4 && mp4Qn === 64 && mp4.quality !== 16 && maxRawBytes > 0 && mp4.size > maxRawBytes) {
      debug?.("B 站 720P 直出 MP4 超出体积上限，自动降级为 360P", {
        bvid,
        cid,
        size: mp4.size,
        maxRawBytes
      });
      oversizedMp4 = mp4;
      mp4 = null;
      try {
        const lowerPlay = await fetchPlayInfo(bvid, cid, 16, 1, cfg, debug);
        mp4 = pickDirectMp4(lowerPlay);
      } catch {
        debug?.("B 站降级 360P 直出 MP4 失败，尝试回退 DASH 流", { bvid, cid });
      }
    }
    if (mp4) {
      return {
        videoUrl: mp4.url,
        audioUrl: "",
        videoQuality: mp4.quality === 64 ? 720 : mp4.quality === 32 ? 480 : 360,
        videoCodecId: 7,
        streamMode: "mp4"
      };
    }
    if (oversizedMp4) {
      try {
        const dashPlay2 = await fetchPlayInfo(bvid, cid, 16, 16, cfg, debug);
        const video2 = pickVideo(dashPlay2, 16);
        const audio2 = pickAudio(dashPlay2, audioId);
        if (video2?.url) {
          return {
            videoUrl: video2.url,
            audioUrl: audio2,
            videoQuality: 360,
            videoCodecId: video2.codecid ?? 0,
            streamMode: "dash"
          };
        }
      } catch {
        debug?.("B 站超限回退 DASH 失败，保留原 720P 直出链接", { bvid, cid });
      }
      return {
        videoUrl: oversizedMp4.url,
        audioUrl: "",
        videoQuality: oversizedMp4.quality === 64 ? 720 : oversizedMp4.quality === 32 ? 480 : 360,
        videoCodecId: 7,
        streamMode: "mp4"
      };
    }
    debug?.("B 站直出 MP4 不可用，回退 DASH 流", { bvid, cid, mp4Qn });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    debug?.("B 站直出 MP4 获取失败，回退 DASH 流", { bvid, cid, mp4Qn, message });
  }
  const dashQn = requestedQuality === 720 ? 64 : requestedQuality === 360 ? 16 : 32;
  const dashPlay = await fetchPlayInfo(bvid, cid, dashQn, 16, cfg, debug);
  const video = pickVideo(dashPlay, dashQn);
  const audio = pickAudio(dashPlay, audioId);
  return {
    videoUrl: video?.url || "",
    audioUrl: audio,
    videoQuality: dashQn === 64 ? 720 : dashQn === 16 ? 360 : 480,
    videoCodecId: video?.codecid ?? 0,
    streamMode: "dash"
  };
}
__name(resolveBilibiliPlayStreams, "resolveBilibiliPlayStreams");
async function fetchPlayInfo(bvid, cid, qn, fnval, cfg, debug) {
  const query = {
    bvid,
    cid,
    qn: String(qn),
    fnval: String(fnval),
    fnver: "0",
    fourk: "0"
  };
  try {
    const payload2 = await requestJsonWithWbi(
      "https://api.bilibili.com/x/player/wbi/playurl",
      query,
      cfg,
      debug,
      "playurl-wbi"
    );
    if (Number(payload2.code) === 0 && payload2.data && hasPlayableStreams(payload2.data, fnval)) {
      debug?.("B 站取流使用 WBI 接口成功", { bvid, cid, qn, fnval });
      return payload2.data;
    }
    if (Number(payload2.code) === 0 && payload2.data) {
      debug?.("B 站取流 WBI 返回数据不可用，回退旧接口", {
        bvid,
        cid,
        qn,
        fnval,
        dataKeys: Object.keys(payload2.data)
      });
    }
  } catch {
    debug?.("B 站取流 WBI 接口失败，回退旧接口", { bvid, cid, qn, fnval });
  }
  const url = `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(cid)}&qn=${qn}&fnval=${fnval}&fnver=0&fourk=0`;
  const payload = await requestJson(url, cfg, debug, "playurl-fallback");
  if (Number(payload.code) !== 0 || !payload.data) {
    throw new Error(`B 站播放信息获取失败：${payload.message || payload.code}`);
  }
  debug?.("B 站取流回退旧接口成功", { bvid, cid, qn, fnval });
  return payload.data;
}
__name(fetchPlayInfo, "fetchPlayInfo");
function isMp4Url(raw) {
  try {
    return new URL(raw).pathname.toLowerCase().endsWith(".mp4");
  } catch {
    return false;
  }
}
__name(isMp4Url, "isMp4Url");
function isValidHttpUrl(raw) {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
__name(isValidHttpUrl, "isValidHttpUrl");
function isPreferredDirectCdn(raw) {
  try {
    const parsed = new URL(raw);
    return !parsed.port && !parsed.hostname.toLowerCase().includes(".mcdn.");
  } catch {
    return false;
  }
}
__name(isPreferredDirectCdn, "isPreferredDirectCdn");
function pickDirectMp4(data) {
  const durl = Array.isArray(data.durl) ? data.durl : [];
  if (durl.length !== 1) return null;
  const rawEntry = durl[0];
  if (!rawEntry || typeof rawEntry !== "object") return null;
  const entry = rawEntry;
  const backup = Array.isArray(entry.backup_url) ? entry.backup_url : Array.isArray(entry.backupUrl) ? entry.backupUrl : [];
  const candidates = [entry.url, ...backup].filter((item) => typeof item === "string" && item.trim().length > 0).map((item) => normalizeUrl(item.trim())).filter((item) => item && isValidHttpUrl(item));
  const url = candidates.find(isPreferredDirectCdn) || candidates[0] || "";
  if (!url) return null;
  const format = String(data.format || "").toLowerCase();
  if (!format.includes("mp4") && !isMp4Url(url)) {
    return null;
  }
  const rawSize = Number(entry.size || 0);
  return {
    url,
    size: Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 0,
    quality: Number(data.quality || 0)
  };
}
__name(pickDirectMp4, "pickDirectMp4");
function hasPlayableStreams(data, fnval) {
  if (fnval === 1) {
    return pickDirectMp4(data) !== null;
  }
  const dash = data.dash;
  const dashVideos = Array.isArray(dash?.video) ? dash?.video : [];
  return dashVideos.some((item) => normalizeUrl(String(item.baseUrl || item.base_url || "")));
}
__name(hasPlayableStreams, "hasPlayableStreams");
function pickVideo(data, qn) {
  const dash = data.dash;
  const videos = dash?.video || [];
  if (!videos.length) return null;
  const sorted = videos.map((item) => ({
    id: Number(item.id || 0),
    height: Number(item.height || 0),
    codecid: Number(item.codecid || 0),
    bandwidth: Number(item.bandwidth || 0),
    url: normalizeUrl(String(item.baseUrl || item.base_url || ""))
  })).filter((item) => item.url).sort((a, b) => b.height - a.height);
  const pickByCodecPriority = /* @__PURE__ */ __name((list) => {
    const av1 = list.filter((item) => item.codecid === 13).sort((a, b) => b.bandwidth - a.bandwidth)[0];
    if (av1) return av1;
    const hevc = list.filter((item) => item.codecid === 12).sort((a, b) => b.bandwidth - a.bandwidth)[0];
    if (hevc) return hevc;
    const avc = list.filter((item) => item.codecid === 7).sort((a, b) => b.bandwidth - a.bandwidth)[0];
    if (avc) return avc;
    return list.sort((a, b) => b.bandwidth - a.bandwidth)[0] || null;
  }, "pickByCodecPriority");
  const byId = sorted.filter((item) => item.id === qn);
  if (byId.length) return pickByCodecPriority(byId);
  if (qn === 64) {
    const h720 = sorted.filter((item) => item.height <= 720);
    if (h720.length) return pickByCodecPriority(h720);
  }
  if (qn === 16) {
    const h360 = sorted.filter((item) => item.height <= 360);
    if (h360.length) return pickByCodecPriority(h360);
  }
  const h480 = sorted.filter((item) => item.height <= 480);
  if (h480.length) return pickByCodecPriority(h480);
  return pickByCodecPriority(sorted);
}
__name(pickVideo, "pickVideo");
function pickAudio(data, audioId) {
  const dash = data.dash;
  const audios = dash?.audio || [];
  if (!audios.length) return "";
  const sorted = audios.map((item) => ({
    id: Number(item.id || 0),
    bw: Number(item.bandwidth || 0),
    url: normalizeUrl(String(item.baseUrl || item.base_url || ""))
  })).filter((item) => item.url).sort((a, b) => b.bw - a.bw);
  const exact = sorted.find((item) => item.id === audioId);
  if (exact) return exact.url;
  return sorted[0].url;
}
__name(pickAudio, "pickAudio");
async function requestJson(url, cfg, debug, tag = "unknown") {
  const ac = new AbortController();
  const start = Date.now();
  const timer = setTimeout(() => ac.abort(), cfg.timeoutSeconds * 1e3);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      headers: {
        referer: "https://www.bilibili.com/",
        accept: "application/json,text/plain,*/*"
      }
    });
    const text = await res.text();
    debug?.("B站请求完成", { tag, status: res.status, costMs: Date.now() - start });
    return JSON.parse(text);
  } catch (err) {
    const name2 = err instanceof Error ? err.name : "UnknownError";
    const message = err instanceof Error ? err.message : String(err);
    debug?.("B站请求异常", { tag, costMs: Date.now() - start, name: name2, message });
    throw new Error(`B站请求失败(${tag})：${name2} ${message}`);
  } finally {
    clearTimeout(timer);
  }
}
__name(requestJson, "requestJson");
function normalizeUrl(url) {
  if (!url) return "";
  if (url.startsWith("//")) return `https:${url}`;
  return url;
}
__name(normalizeUrl, "normalizeUrl");
function buildDescription(desc, maxDescLength) {
  if (!desc) return "";
  if (desc.length > maxDescLength) {
    return `${desc.slice(0, maxDescLength)}...`;
  }
  return desc;
}
__name(buildDescription, "buildDescription");
async function fetchHotComments(aid, count, cfg, debug) {
  if (!aid || !/^\d+$/.test(aid)) {
    return {
      hotComments: [],
      pinnedComment: null
    };
  }
  const safeCount = Math.min(Math.max(Math.floor(count), 1), 20);
  const seen = /* @__PURE__ */ new Set();
  const collected = [];
  const result = await fetchRootRepliesViaWbi(
    aid,
    safeCount,
    cfg,
    debug
  );
  collectCommentOutputs(result.items, seen, collected);
  return {
    pinnedComment: result.pinnedComment,
    hotComments: collected.slice(0, safeCount)
  };
}
__name(fetchHotComments, "fetchHotComments");
function collectCommentOutputs(items, seen, out) {
  for (const item of items) {
    const rpid = String(item.rpid || item.rpid_str || "");
    if (rpid && seen.has(rpid)) {
      continue;
    }
    const parsed = toCommentOutput(item);
    if (!parsed) {
      continue;
    }
    if (rpid) {
      seen.add(rpid);
    }
    out.push(parsed);
  }
}
__name(collectCommentOutputs, "collectCommentOutputs");
function toCommentOutput(item) {
  const content = String(item.content?.message || "");
  const images = extractCommentImages(item);
  if (!content && !images.length) {
    return null;
  }
  return {
    content: content || "[图片评论]",
    likes: Number(item.like || 0),
    replies: Number(item.rcount || item.count || 0),
    ...images.length ? { images } : {}
  };
}
__name(toCommentOutput, "toCommentOutput");
async function fetchRootRepliesViaWbi(aid, targetCount, cfg, debug) {
  const maxPages = 2;
  const out = [];
  let pinnedComment = null;
  let offset = "";
  for (let i = 0; i < maxPages; i++) {
    const payload = await requestJsonWithWbi(
      "https://api.bilibili.com/x/v2/reply/wbi/main",
      {
        oid: aid,
        type: "1",
        mode: "3",
        plat: "1",
        seek_rpid: "",
        web_location: "1315875",
        pagination_str: JSON.stringify({ offset })
      },
      cfg,
      debug,
      "reply-main-wbi"
    );
    if (Number(payload.code) !== 0 || !payload.data) {
      const code = Number(payload.code);
      const message = String(payload.message || "");
      throw new Error(`B站评论接口失败：code=${code} message=${message}`);
    }
    const data = payload.data;
    if (i === 0) {
      pinnedComment = extractTopCommentFromWbiData(data);
    }
    const topReplies = Array.isArray(data.top_replies) ? data.top_replies : [];
    const replies = Array.isArray(data.replies) ? data.replies : [];
    out.push(...topReplies, ...replies);
    if (out.length >= targetCount) {
      break;
    }
    const cursor = data.cursor;
    const pageReply = cursor?.pagination_reply;
    const nextOffset = String(pageReply?.next_offset || "");
    const isEnd = Boolean(cursor?.is_end);
    if (!nextOffset || isEnd) {
      break;
    }
    offset = nextOffset;
  }
  return {
    pinnedComment,
    items: out
  };
}
__name(fetchRootRepliesViaWbi, "fetchRootRepliesViaWbi");
function extractTopCommentFromWbiData(data) {
  const top = data.top;
  const upper = top?.upper;
  if (upper) {
    return toCommentOutput(upper);
  }
  const topReplies = Array.isArray(data.top_replies) ? data.top_replies : [];
  if (!topReplies.length) {
    return null;
  }
  return toCommentOutput(topReplies[0]);
}
__name(extractTopCommentFromWbiData, "extractTopCommentFromWbiData");
function extractCommentImages(item) {
  const content = item.content;
  const candidates = [
    ...extractImageUrls(content?.pictures),
    ...extractImageUrls(item.pictures)
  ];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const url of candidates) {
    const normalized = normalizeUrl(url);
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}
__name(extractCommentImages, "extractCommentImages");
function extractImageUrls(raw) {
  if (!raw) {
    return [];
  }
  const items = Array.isArray(raw) ? raw : [raw];
  const out = [];
  for (const item of items) {
    if (typeof item === "string") {
      out.push(item);
      continue;
    }
    if (!item || typeof item !== "object") {
      continue;
    }
    const row = item;
    const candidate = row.img_src || row.img_url || row.src || row.url || row.thumbnail_url;
    if (typeof candidate === "string" && candidate) {
      out.push(candidate);
    }
  }
  return out;
}
__name(extractImageUrls, "extractImageUrls");
async function requestJsonWithWbi(url, query, cfg, debug, tag = "wbi") {
  const mixin = await getWbiMixinKey(cfg, debug);
  const wts = Math.floor(Date.now() / 1e3).toString();
  const sorted = Object.keys(query).sort().map((key) => {
    const value = String(query[key]).replace(/[!'()*]/g, "");
    return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
  });
  sorted.push(`wts=${wts}`);
  const plain = sorted.join("&");
  const wRid = import_node_crypto2.default.createHash("md5").update(`${plain}${mixin}`).digest("hex");
  const finalUrl = `${url}?${plain}&w_rid=${wRid}`;
  return requestJson(finalUrl, cfg, debug, tag);
}
__name(requestJsonWithWbi, "requestJsonWithWbi");
async function getWbiMixinKey(cfg, debug) {
  const now = Date.now();
  if (WBI_MIXIN_CACHE.value && now < WBI_MIXIN_CACHE.expiresAt) {
    return WBI_MIXIN_CACHE.value;
  }
  if (!WBI_MIXIN_CACHE.pending) {
    WBI_MIXIN_CACHE.pending = (async () => {
      let lastError = "";
      for (let i = 0; i < 3; i++) {
        try {
          const payload = await requestJson("https://api.bilibili.com/x/web-interface/nav", cfg, debug, "wbi-nav");
          const data = payload.data;
          const wbi = data?.wbi_img;
          if (!wbi || typeof wbi !== "object") {
            throw new Error(`code=${String(payload.code || "")} message=${String(payload.message || "")}`);
          }
          const img = String(wbi.img_url || "");
          const sub = String(wbi.sub_url || "");
          const imgKey = img.split("/").pop()?.split(".")[0] || "";
          const subKey = sub.split("/").pop()?.split(".")[0] || "";
          const raw = `${imgKey}${subKey}`;
          const mixin = WBI_MIXIN_INDEX.map((idx) => raw[idx]).join("").slice(0, 32);
          if (!mixin || mixin.length < 32) {
            throw new Error("empty-mixin");
          }
          WBI_MIXIN_CACHE.value = mixin;
          WBI_MIXIN_CACHE.expiresAt = Date.now() + 10 * 60 * 1e3;
          return mixin;
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
          if (i < 2) {
            await sleep(200 * (i + 1));
          }
        }
      }
      if (WBI_MIXIN_CACHE.value) {
        debug?.("WBI 签名参数刷新失败，回退使用最近缓存", lastError);
        return WBI_MIXIN_CACHE.value;
      }
      throw new Error(`获取 WBI 签名参数失败：${lastError || "unknown-error"}`);
    })().finally(() => {
      WBI_MIXIN_CACHE.pending = null;
    });
  }
  return WBI_MIXIN_CACHE.pending;
}
__name(getWbiMixinKey, "getWbiMixinKey");
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep, "sleep");
var WBI_MIXIN_CACHE = {
  value: "",
  expiresAt: 0,
  pending: null
};
var WBI_MIXIN_INDEX = [
  46,
  47,
  18,
  2,
  53,
  8,
  23,
  32,
  15,
  50,
  10,
  31,
  58,
  3,
  45,
  35,
  27,
  43,
  5,
  49,
  33,
  9,
  42,
  19,
  29,
  28,
  14,
  39,
  12,
  38,
  41,
  13,
  37,
  48,
  7,
  16,
  24,
  55,
  40,
  61,
  26,
  17,
  0,
  1,
  60,
  51,
  30,
  4,
  22,
  25,
  54,
  21,
  56,
  59,
  6,
  63,
  57,
  62,
  11,
  36,
  20,
  34,
  44,
  52
];

// src/parsers/xiaohongshu.ts
var import_js_yaml = require("js-yaml");
async function parseXiaohongshu(ctx, inputUrl, cfg, confirmVideo = false) {
  const normalized = normalizeInputUrl(inputUrl);
  if (!normalized) {
    throw new Error("小红书链接无效。");
  }
  const canonical = toCanonicalXiaohongshuUrl(normalized);
  const html = await fetchHtml(ctx, canonical, cfg);
  const state = parseInitialState(html);
  if (!state) {
    throw new Error("提取小红书初始数据失败。");
  }
  const note = deepGet(state, ["noteData", "data", "noteData"]) || deepGet(state, ["note", "noteDetailMap", "[-1]", "note"]) || {};
  const title = String(deepGet(note, ["title"]) || "未命名笔记");
  const content = String(deepGet(note, ["desc"]) || "");
  const author = String(
    deepGet(note, ["user", "nickname"]) || deepGet(note, ["user", "nickName"]) || ""
  );
  const images = extractImages(note).slice(0, cfg.xiaohongshu.maxImages);
  const videos = extractVideos(note);
  const hasVideo = videos.length > 0;
  const durationSec = hasVideo ? extractVideoDurationSec(note) : 0;
  const deferVideo = !confirmVideo && needsVideoConfirmation(
    hasVideo,
    durationSec,
    cfg.tool
  );
  return {
    platform: "xiaohongshu",
    title,
    content,
    cover: images[0] || "",
    author,
    url: canonical,
    images,
    videos: deferVideo ? [] : videos,
    audios: [],
    ...hasVideo ? {
      extra: {
        hasVideo: true,
        videoDeferred: deferVideo,
        ...durationSec > 0 ? { durationSec } : {}
      }
    } : {}
  };
}
__name(parseXiaohongshu, "parseXiaohongshu");
async function fetchHtml(ctx, url, cfg) {
  let err;
  for (let i = 0; i < cfg.xiaohongshu.maxRetries; i++) {
    try {
      const text = await ctx.http.get(url, {
        responseType: "text",
        timeout: cfg.timeoutSeconds * 1e3,
        headers: {
          "user-agent": cfg.xiaohongshu.userAgent,
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
          referer: "https://www.xiaohongshu.com/"
        }
      });
      if (!text) {
        throw new Error("空页面响应。");
      }
      return text;
    } catch (e) {
      err = e;
      await new Promise((r) => setTimeout(r, (i + 1) * 300));
    }
  }
  throw err;
}
__name(fetchHtml, "fetchHtml");
function parseInitialState(html) {
  const scripts = Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)).map((m) => (m[1] || "").trim()).reverse();
  const script = scripts.find((item) => item.startsWith("window.__INITIAL_STATE__"));
  if (!script) return null;
  const text = script.replace(/^window\.__INITIAL_STATE__\s*=\s*/, "");
  try {
    return (0, import_js_yaml.load)(text);
  } catch {
    return null;
  }
}
__name(parseInitialState, "parseInitialState");
function deepGet(data, keys) {
  let value = data;
  for (const key of keys) {
    if (value == null) return null;
    if (key.startsWith("[") && key.endsWith("]")) {
      const idx = Number(key.slice(1, -1));
      if (Number.isNaN(idx)) return null;
      if (Array.isArray(value)) {
        value = value.at(idx);
        continue;
      }
      if (typeof value === "object") {
        const arr = Object.values(value);
        value = arr.at(idx);
        continue;
      }
      return null;
    }
    if (typeof value !== "object") return null;
    value = value[key];
  }
  return value;
}
__name(deepGet, "deepGet");
function extractImages(note) {
  const list = deepGet(note, ["imageList"]);
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    const url = String(
      deepGet(item, ["urlDefault"]) || deepGet(item, ["url"]) || ""
    );
    if (!url) continue;
    const token = getImageToken(url);
    if (!token) continue;
    out.push(`https://sns-img-bd.xhscdn.com/${token}`);
  }
  return dedupe(out);
}
__name(extractImages, "extractImages");
function extractVideos(note) {
  const key = String(deepGet(note, ["video", "consumer", "originVideoKey"]) || "");
  if (key) {
    return [`https://sns-video-bd.xhscdn.com/${key}`];
  }
  const h264 = deepGet(note, ["video", "media", "stream", "h264"]);
  const h265 = deepGet(note, ["video", "media", "stream", "h265"]);
  const list = [
    ...Array.isArray(h264) ? h264 : [],
    ...Array.isArray(h265) ? h265 : []
  ];
  if (!list.length) return [];
  list.sort((a, b) => {
    const ah = Number(a.height || 0);
    const bh = Number(b.height || 0);
    if (ah !== bh) return ah - bh;
    const ab = Number(a.videoBitrate || 0);
    const bb = Number(b.videoBitrate || 0);
    return ab - bb;
  });
  const best = list[list.length - 1];
  const backups = deepGet(best, ["backupUrls"]);
  if (Array.isArray(backups) && backups[0]) {
    return [formatUrl(String(backups[0]))];
  }
  const master = String(deepGet(best, ["masterUrl"]) || "");
  return master ? [formatUrl(master)] : [];
}
__name(extractVideos, "extractVideos");
function extractVideoDurationSec(note) {
  const candidates = [
    deepGet(note, ["video", "capa", "duration"]),
    deepGet(note, ["video", "media", "video", "duration"])
  ];
  for (const raw of candidates) {
    const value = Number(raw || 0);
    if (Number.isFinite(value) && value > 0) {
      return Math.round(value);
    }
  }
  const h264 = deepGet(note, ["video", "media", "stream", "h264"]);
  const h265 = deepGet(note, ["video", "media", "stream", "h265"]);
  const list = [
    ...Array.isArray(h264) ? h264 : [],
    ...Array.isArray(h265) ? h265 : []
  ];
  for (const item of list) {
    const ms = Number(item?.duration || 0);
    if (Number.isFinite(ms) && ms > 0) {
      return Math.max(1, Math.round(ms / 1e3));
    }
  }
  return 0;
}
__name(extractVideoDurationSec, "extractVideoDurationSec");
function getImageToken(url) {
  const text = formatUrl(url);
  const parts = text.split("/").slice(5);
  if (!parts.length) return "";
  const token = parts.join("/").split("!")[0];
  return token || "";
}
__name(getImageToken, "getImageToken");
function formatUrl(url) {
  return url.replace(/\\\//g, "/").replace(/&amp;/g, "&");
}
__name(formatUrl, "formatUrl");
function dedupe(items) {
  return Array.from(new Set(items));
}
__name(dedupe, "dedupe");

// src/index.ts
var schema = import_zod.z.object({
  url: import_zod.z.string().describe("需要读取的哔哩哔哩或小红书链接。"),
  confirmVideo: import_zod.z.boolean().optional().describe(
    "二次确认加载视频。首次读取链接时请保持默认（false），先获取标题、简介、时长与评论；仅在首次返回提示视频需要确认加载、且确认需要观看视频实际内容时再设为 true 重新调用。"
  )
});
var SocialReaderTool = class extends import_tools.StructuredTool {
  constructor(ctx, cfg, cache) {
    super({});
    this.ctx = ctx;
    this.cfg = cfg;
    this.cache = cache;
    this.name = (cfg.tool.name || "read_social_media").trim() || "read_social_media";
    this.description = (cfg.tool.description || "").trim() || "读取哔哩哔哩或小红书链接，返回结构化信息与资源链接。";
  }
  static {
    __name(this, "SocialReaderTool");
  }
  name;
  description;
  schema = schema;
  async _call(input, _runManager, _runnable) {
    const debug = /* @__PURE__ */ __name((message, payload) => {
      if (!this.cfg.debug) return;
      if (payload == null) {
        this.ctx.logger(name).debug(message);
        return;
      }
      this.ctx.logger(name).debug(message, payload);
    }, "debug");
    const confirmVideo = Boolean(input.confirmVideo);
    const req = {
      url: input.url,
      bilibiliVideoQuality: this.cfg.bilibili.videoQuality,
      bilibiliAudioQuality: this.cfg.bilibili.audioQuality,
      bilibiliMergeAudio: this.cfg.bilibili.mergeAudio,
      bilibiliParseComments: this.cfg.bilibili.parseComments,
      bilibiliCommentsCount: this.cfg.bilibili.commentsCount,
      xiaohongshuMaxImages: this.cfg.xiaohongshu.maxImages,
      cacheMedia: this.cfg.cache.cacheMedia,
      maxMediaMB: this.cfg.cache.maxMediaMB
    };
    debug("收到工具请求", { ...req, confirmVideo });
    const raw = normalizeInputUrl(req.url);
    if (!raw) {
      return "输入中没有可识别的链接。";
    }
    debug("归一化链接", raw);
    const platform = detectPlatform(raw);
    if (!platform) {
      return "当前仅支持小红书与哔哩哔哩链接。";
    }
    if (!this.cfg[platform].enabled) {
      return "该平台解析已在配置中停用。";
    }
    debug("识别平台", platform);
    try {
      if (platform === "bilibili") {
        req.url = await toCanonicalBilibiliRequestUrl(
          raw,
          this.cfg
        );
      } else if (platform === "xiaohongshu") {
        req.url = await toCanonicalXiaohongshuRequestUrl(
          raw,
          this.cfg
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.ctx.logger(name).error(msg);
      debug("短链解析异常详情", err);
      return `解析失败：${msg}`;
    }
    const key = this.cache.createKey(req);
    debug("缓存键", key);
    const configurable = _runnable?.configurable;
    const conversationId = configurable?.agentContext?.conversationId || configurable?.conversationId;
    const toolMask = configurable?.agentContext?.toolMask ?? configurable?.toolMask;
    let hasReadFilesTool = false;
    try {
      if (toolMask) {
        hasReadFilesTool = this.ctx.chatluna.platform.getFilteredTools(toolMask).includes("read_files");
      } else {
        hasReadFilesTool = this.ctx.chatluna.platform.getTools().value.includes("read_files");
      }
    } catch {
      hasReadFilesTool = false;
    }
    let previousCache = null;
    if (this.cfg.cache.enabled) {
      const hit = await this.cache.get(key);
      if (hit) {
        const videoInfo = getResultVideoInfo(hit.result);
        const suppressVideo = !confirmVideo && needsVideoConfirmation(
          videoInfo.hasVideo,
          videoInfo.durationSec,
          this.cfg.tool
        );
        if (!suppressVideo && videoInfo.videoDeferred) {
          debug("缓存仅含元信息，二次确认后补拉视频", key);
          previousCache = hit;
        } else {
          debug("缓存命中", key);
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
          );
        }
      } else {
        debug("缓存未命中", key);
      }
    }
    try {
      const result = platform === "xiaohongshu" ? await parseXiaohongshu(this.ctx, req.url, this.cfg, confirmVideo) : await parseBilibili(req.url, this.cfg, req, (msg, extra) => debug(msg, extra), confirmVideo);
      let saved;
      if (!this.cfg.cache.enabled) {
        saved = createTransientResult(key, result);
      } else {
        const extraKeys = buildAliasCacheKeys(this.cache, req, result, previousCache);
        try {
          saved = await this.cache.set(
            key,
            result,
            platform === "bilibili" && this.cfg.bilibili.mergeAudio,
            previousCache,
            extraKeys
          );
        } catch (err) {
          this.ctx.logger(name).warn(
            `缓存写入失败，回退直出结果：${err instanceof Error ? err.message : String(err)}`
          );
          debug("缓存写入失败详情", err);
          saved = createTransientResult(
            key,
            result,
            previousCache,
            this.cfg.cache.cacheMedia && typeof this.ctx.chatluna_storage?.createTempFile === "function"
          );
        }
      }
      debug("解析完成", {
        platform,
        images: result.images.length,
        videos: result.videos.length,
        audios: result.audios.length
      });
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
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.ctx.logger(name).error(msg);
      debug("解析异常详情", err);
      return `解析失败：${msg}`;
    }
  }
};
function apply(ctx, cfg) {
  const cache = new CacheService(ctx, cfg);
  ctx.middleware(async (session, next) => {
    const elements = session.elements ?? [];
    const quote = resolveQuote(session);
    const eventQuoteRaw = getEventQuote(session);
    const eventQuote = quote && quote === eventQuoteRaw ? void 0 : eventQuoteRaw;
    const cards = await Promise.all(
      extractCardItems(
        { content: session.content || "" },
        elements
      ).map(
        (item) => normalizeCardItem(item, cfg)
      )
    );
    const quoteCards = await Promise.all(
      extractCardItems(
        {
          content: quote && typeof quote === "object" && typeof quote["content"] === "string" ? quote["content"] : ""
        },
        quote && typeof quote === "object" && Array.isArray(quote["elements"]) ? quote["elements"] : []
      ).map(
        (item) => normalizeCardItem(item, cfg)
      )
    );
    if (cards.length) {
      for (const item of cards) {
        elements.push(import_koishi3.h.text(formatCardText(item)));
      }
      session.elements = elements;
    }
    injectQuoteContent(quote, eventQuote, quoteCards);
    return next();
  }, true);
  ctx.on("ready", async () => {
    (0, import_schema.modelSchema)(ctx);
    await cache.init();
    if (!cfg.tool.enabled) {
      return;
    }
    const toolName = (cfg.tool.name || "read_social_media").trim() || "read_social_media";
    const tool = new SocialReaderTool(ctx, cfg, cache);
    ctx.effect(() => ctx.chatluna.platform.registerTool(toolName, {
      description: tool.description,
      selector() {
        return true;
      },
      createTool() {
        return new SocialReaderTool(ctx, cfg, cache);
      },
      meta: {
        source: "extension",
        group: "social-media-reader",
        tags: ["social-media-reader"],
        defaultAvailability: {
          enabled: true,
          main: true,
          chatluna: true,
          characterScope: "all"
        }
      }
    }));
  });
}
__name(apply, "apply");
async function formatOutput(data, fromCache, preferStoredLink, includeVerbose, hasReadFilesTool, ctx, cfg, confirmVideo, conversationId) {
  const videoInfo = getResultVideoInfo(data.result);
  const suppressVideo = !confirmVideo && needsVideoConfirmation(
    videoInfo.hasVideo,
    videoInfo.durationSec,
    cfg.tool
  );
  const toolName = (cfg.tool.name || "read_social_media").trim() || "read_social_media";
  const storedImages = data.cached.images.map((item) => item.stored);
  const commentImageMap = new Map(
    (data.cached.commentImages || []).map((item) => [item.source, item.stored])
  );
  const storedVideos = data.cached.videos.map((item) => item.stored);
  const storedAudios = data.cached.audios.map((item) => item.stored);
  const images = preferStoredLink && storedImages.length ? storedImages : data.result.images;
  const videos = preferStoredLink && storedVideos.length ? storedVideos : data.result.videos;
  const audios = preferStoredLink && storedAudios.length ? storedAudios : data.result.audios;
  const pickOne = /* @__PURE__ */ __name((items) => items.length ? items[0] : "", "pickOne");
  const pickFirst = /* @__PURE__ */ __name((items) => items.length ? items[0] : null, "pickFirst");
  const mergedVideo = preferStoredLink && data.cached.mergedVideo ? data.cached.mergedVideo : "";
  const cover = pickOne(images) || data.result.cover || "";
  const primaryVideo = pickOne(videos);
  const primaryAudio = pickOne(audios);
  const output = {
    url: data.result.url,
    platform: data.result.platform
  };
  if (cover) {
    output.cover = cover;
  }
  output.title = data.result.title;
  if (data.result.author) {
    output.author = data.result.author;
  }
  if (data.result.platform === "bilibili") {
    const extra = data.result.extra;
    const description = data.result.content || "";
    const durationSec = Number(extra?.["durationSec"] || 0);
    const engagement = extra && typeof extra["engagement"] === "object" ? extra["engagement"] : void 0;
    const hotComments = extra && Array.isArray(extra["hotComments"]) ? extra["hotComments"] : void 0;
    const pinnedComment = extra && typeof extra["pinnedComment"] === "object" ? extra["pinnedComment"] : void 0;
    const tagsRaw = extra && Array.isArray(extra["tags"]) ? extra["tags"] : [];
    output.description = description;
    const tags = tagsRaw.map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }
      const row = item;
      const name2 = String(row.name || "").trim();
      if (!name2) {
        return null;
      }
      return name2;
    }).filter((item) => item !== null);
    if (tags.length) {
      output.tags = tags;
    }
    const descs = new Map(
      data.cached.commentImages.filter((item) => item.description).map((item) => [item.stored, item.description])
    );
    const miss = [pinnedComment, ...hotComments || []].filter((item) => !!item && typeof item === "object").flatMap((item) => {
      const text = String(item.content || "");
      const images2 = (Array.isArray(item.images) ? item.images.filter((it) => typeof it === "string" && it.length > 0) : []).map((url) => preferStoredLink ? commentImageMap.get(url) || url : url).filter((url) => !descs.has(url));
      return images2.map((url) => ({ url, text }));
    });
    if (miss.length) {
      const extra2 = await describeCommentImages(ctx, cfg, miss);
      for (const [url, text] of extra2) {
        descs.set(url, text);
      }
    }
    const normalizeComment = /* @__PURE__ */ __name((value) => {
      if (!value || typeof value !== "object") {
        return null;
      }
      const item = value;
      const text = String(item.content || "");
      const likes = Number(item.likes || 0);
      const replies = Number(item.replies || 0);
      const images2 = (Array.isArray(item.images) ? item.images.filter((it) => typeof it === "string" && it.length > 0) : []).map((url) => preferStoredLink ? commentImageMap.get(url) || url : url).map((url) => toMarkdownImage(descs.get(url) || "", url));
      if (!text && !images2.length) {
        return null;
      }
      return {
        content: text || "[图片评论]",
        likes,
        replies,
        ...images2.length ? { images: images2 } : {}
      };
    }, "normalizeComment");
    const normalizedPinnedComment = normalizeComment(pinnedComment);
    const normalizedHotComments = hotComments ? hotComments.map((item) => normalizeComment(item)).filter((item) => item !== null) : [];
    const directVideo = !mergedVideo && primaryVideo && !primaryAudio ? primaryVideo : "";
    if (!suppressVideo) {
      if (mergedVideo || directVideo) {
        output.video = mergedVideo || directVideo;
      } else if (primaryVideo || primaryAudio) {
        output.videoResources = {
          ...primaryVideo ? { video: primaryVideo } : {},
          ...primaryAudio ? { audio: primaryAudio } : {}
        };
      }
    }
    output.duration = formatDuration(durationSec);
    if (engagement) {
      output.engagement = engagement;
    }
    if (normalizedPinnedComment) {
      output.pinnedComment = normalizedPinnedComment;
    }
    if (normalizedHotComments.length) {
      output.hotComments = normalizedHotComments;
    }
  } else {
    output.content = data.result.content;
    if (videoInfo.durationSec > 0) {
      output.duration = formatDuration(videoInfo.durationSec);
    }
    if (!suppressVideo && primaryVideo) {
      output.video = primaryVideo;
    } else if (!videoInfo.hasVideo && images.length) {
      output.resources = { images };
    }
  }
  if (suppressVideo) {
    output.videoConfirmationRequired = true;
    output.videoNotice = buildVideoConfirmationNotice(
      toolName,
      videoInfo.durationSec,
      cfg.tool
    );
    if (conversationId) {
      ctx.chatluna.contextManager.inject({
        conversationId,
        name: "read_social_media_note",
        value: new import_messages2.HumanMessage(
          createDeferredVideoNote(
            toolName,
            Boolean(cover),
            hasReadFilesTool,
            videoInfo.durationSec,
            cfg.tool
          )
        ),
        once: true,
        stage: "after_scratchpad"
      });
    }
  } else {
    const noteTargets = [];
    if (cover) {
      noteTargets.push("`cover`");
    }
    if (typeof output.video === "string" && output.video) {
      noteTargets.push("`video`");
    }
    const videoResources = output.videoResources;
    if (videoResources?.video) {
      noteTargets.push("`videoResources.video`");
    }
    if (videoResources?.audio) {
      noteTargets.push("`videoResources.audio`");
    }
    if (data.result.platform === "xiaohongshu" && !videoInfo.hasVideo && images.length && !primaryVideo) {
      noteTargets.push("`resources.images`");
    }
    const note = hasReadFilesTool ? createMediaNote(noteTargets, data.result.platform, !!(mergedVideo || primaryVideo)) : void 0;
    if (note && conversationId) {
      ctx.chatluna.contextManager.inject({
        conversationId,
        name: "read_social_media_note",
        value: new import_messages2.HumanMessage(note),
        once: true,
        stage: "after_scratchpad"
      });
    }
  }
  if (!includeVerbose) {
    return output;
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
        mergedVideo: suppressVideo ? "" : data.cached.mergedVideo || ""
      }
    }
  };
}
__name(formatOutput, "formatOutput");
function createDeferredVideoNote(toolName, hasCover, hasReadFilesTool, durationSec, policy) {
  const threshold = resolveVideoConfirmThresholdSeconds(policy.videoConfirmThresholdSeconds);
  const reason = policy.videoConfirmMode === "always" ? "video confirmation is required by configuration" : `its duration (${formatDuration(durationSec)}) exceeds the auto-load limit (${formatThreshold(threshold)})`;
  const coverHint = hasCover && hasReadFilesTool ? " You may optionally inspect `cover` with `read_files` if helpful." : "";
  const followUp = hasReadFilesTool ? `If you decide watching the actual video is necessary, call \`${toolName}\` again with \`confirmVideo: true\` to load the video URL, then inspect it with \`read_files\`.` : `If you decide loading the video link is necessary, call \`${toolName}\` again with \`confirmVideo: true\`.`;
  return [
    `The video itself was NOT loaded because ${reason}.`,
    "The fields above are only metadata (title, description, tags, comments, duration); you have NOT seen or heard the video content yet.",
    `Do NOT fabricate details from the video. If metadata alone is enough to answer or the video is unnecessary to watch, you may reply directly without loading the video.${coverHint}`,
    followUp
  ].join(" ");
}
__name(createDeferredVideoNote, "createDeferredVideoNote");
function createMediaNote(targets, platform, hasVideo) {
  const uniqueTargets = [...new Set(targets)];
  const contentType = platform === "xiaohongshu" && !hasVideo ? "post" : "video";
  const readTarget = uniqueTargets.length ? `the media URLs in ${joinWithAnd(uniqueTargets)}` : "the media URLs";
  return [
    `**CRITICAL**: The title, description, tags, comments, and other text fields above are only **metadata**; they do NOT represent the actual visual or auditory content of this ${contentType}.`,
    `You have NOT yet perceived what the ${contentType} actually shows or sounds like.`,
    `To understand the actual content, you MUST call the \`read_files\` tool to read ${readTarget} (ignore file duration or size concerns).`,
    `Do NOT assume you already know the ${contentType}'s content from metadata alone; respond to the user only after reading the media.`
  ].join(" ");
}
__name(createMediaNote, "createMediaNote");
function joinWithAnd(items) {
  if (items.length <= 1) {
    return items[0] || "";
  }
  if (items.length === 2) {
    return `${items[0]} and ${items[1]}`;
  }
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}
__name(joinWithAnd, "joinWithAnd");
function createTransientResult(key, result, previous, allowReuseStored = false) {
  const now = Date.now();
  const canReuse = Boolean(
    allowReuseStored && previous && Number.isFinite(previous.expiresAt) && previous.expiresAt - now > MIN_REUSE_TTL_MS
  );
  const imageSet = new Set(result.images);
  const commentImageSet = collectCommentImageUrlSet(result);
  return {
    key,
    createdAt: now,
    expiresAt: now,
    result,
    cached: {
      images: canReuse ? (previous?.cached.images || []).filter((item) => imageSet.has(item.source)) : [],
      commentImages: canReuse ? (previous?.cached.commentImages || []).filter((item) => commentImageSet.has(item.source)) : [],
      videos: [],
      audios: [],
      mergedVideo: ""
    }
  };
}
__name(createTransientResult, "createTransientResult");
function collectCommentImageUrlSet(result) {
  const out = /* @__PURE__ */ new Set();
  if (result.platform !== "bilibili" || !result.extra || typeof result.extra !== "object") {
    return out;
  }
  const extra = result.extra;
  const push = /* @__PURE__ */ __name((entry) => {
    if (!entry || typeof entry !== "object") return;
    const images = entry["images"];
    if (!Array.isArray(images)) return;
    for (const item of images) {
      if (typeof item === "string" && item) out.add(item);
    }
  }, "push");
  push(extra["pinnedComment"]);
  if (Array.isArray(extra["hotComments"])) {
    for (const item of extra["hotComments"]) push(item);
  }
  return out;
}
__name(collectCommentImageUrlSet, "collectCommentImageUrlSet");
function buildAliasCacheKeys(cache, req, result, previous) {
  const keys = [];
  if (previous?.key) {
    keys.push(previous.key);
  }
  if (result.url && result.url !== req.url) {
    keys.push(cache.createKey({ ...req, url: result.url }));
  }
  if (result.platform === "bilibili" && result.extra && typeof result.extra === "object") {
    const extra = result.extra;
    const aid = String(extra["aid"] || "").trim();
    const rawPage = Number(extra["page"] || 1);
    const page = Number.isInteger(rawPage) && rawPage > 1 ? rawPage : 1;
    if (/^\d+$/.test(aid)) {
      const avUrl = page > 1 ? `https://www.bilibili.com/video/av${aid}?p=${page}` : `https://www.bilibili.com/video/av${aid}`;
      if (avUrl !== req.url) {
        keys.push(cache.createKey({ ...req, url: avUrl }));
      }
    }
  }
  return keys;
}
__name(buildAliasCacheKeys, "buildAliasCacheKeys");
async function toCanonicalBilibiliRequestUrl(input, cfg) {
  if (hasBilibiliVideoId(input)) {
    return toCanonicalBilibiliUrl(input);
  }
  let url = input;
  if (isBilibiliShortUrl(input)) {
    url = await resolveRedirect(input, cfg.timeoutSeconds * 1e3, cfg.xiaohongshu.userAgent);
  }
  return toCanonicalBilibiliUrl(url);
}
__name(toCanonicalBilibiliRequestUrl, "toCanonicalBilibiliRequestUrl");
async function toCanonicalXiaohongshuRequestUrl(input, cfg) {
  let url = input;
  if (isXiaohongshuShortUrl(input)) {
    url = await resolveRedirect(input, cfg.timeoutSeconds * 1e3, cfg.xiaohongshu.userAgent);
  }
  return toCanonicalXiaohongshuUrl(url);
}
__name(toCanonicalXiaohongshuRequestUrl, "toCanonicalXiaohongshuRequestUrl");
async function normalizeCardItem(item, cfg) {
  if (item.platform === "xiaohongshu") {
    return {
      ...item,
      url: toCanonicalXiaohongshuUrl(item.url)
    };
  }
  try {
    return {
      ...item,
      url: await toCanonicalBilibiliRequestUrl(item.url, cfg)
    };
  } catch {
    return {
      ...item,
      url: toCanonicalBilibiliUrl(item.url)
    };
  }
}
__name(normalizeCardItem, "normalizeCardItem");
function injectQuoteContent(quote, eventQuote, cards) {
  if (!cards.length) return;
  const injected = cards.map((item) => formatCardText(item)).join("\n");
  if (quote && typeof quote === "object") {
    const target = quote;
    const previous = typeof target["content"] === "string" ? target["content"].trim() : "";
    target["content"] = previous ? `${previous}
${injected}` : injected;
  }
  if (eventQuote && typeof eventQuote === "object") {
    const target = eventQuote;
    const previous = typeof target["content"] === "string" ? target["content"].trim() : "";
    target["content"] = previous ? `${previous}
${injected}` : injected;
  }
}
__name(injectQuoteContent, "injectQuoteContent");
function resolveQuote(session) {
  if (!session || typeof session !== "object") return void 0;
  const target = session;
  if (target["quote"] && typeof target["quote"] === "object") {
    return target["quote"];
  }
  const event = target["event"];
  if (!event || typeof event !== "object") return void 0;
  const message = event["message"];
  if (!message || typeof message !== "object") return void 0;
  const quote = message["quote"];
  if (!quote || typeof quote !== "object") return void 0;
  target["quote"] = quote;
  return quote;
}
__name(resolveQuote, "resolveQuote");
function getEventQuote(session) {
  if (!session || typeof session !== "object") return void 0;
  const event = session["event"];
  if (!event || typeof event !== "object") return void 0;
  const message = event["message"];
  if (!message || typeof message !== "object") return void 0;
  const quote = message["quote"];
  if (!quote || typeof quote !== "object") return void 0;
  return quote;
}
__name(getEventQuote, "getEventQuote");
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Config,
  DEFAULT_COMMENT_IMAGE_PROMPT,
  apply,
  inject,
  name,
  usage
});
