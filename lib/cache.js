import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fetchMedia, readLimited } from './utils/url.js';
import { describeCommentImages } from './comment-image.js';
const TABLE = 'chatluna_social_media_cache';
export const MIN_REUSE_TTL_MS = 60_000;
export class CacheService {
    ctx;
    cfg;
    warnedStorageUnavailable = false;
    constructor(ctx, cfg) {
        this.ctx = ctx;
        this.cfg = cfg;
    }
    async init() {
        this.ctx.model.extend(TABLE, {
            key: { type: 'string', length: 64 },
            createdAt: 'timestamp',
            expiresAt: 'timestamp',
            result: 'text',
            cached: 'text'
        }, { primary: 'key' });
        if (!this.cfg.cache.enabled)
            return;
        await this.cleanupExpired();
        this.ctx.interval(() => this.cleanupExpired(), 600_000);
    }
    createKey(req) {
        return crypto
            .createHash('sha1')
            .update(JSON.stringify([req, this.cfg.bilibili.maxDescLength, this.cfg.bilibili.describeCommentImages, this.cfg.commentImageService.model, this.cfg.commentImageService.prompt]))
            .digest('hex');
    }
    async get(key) {
        if (!this.cfg.cache.enabled)
            return null;
        const rows = await this.ctx.database.get(TABLE, { key });
        if (!rows.length)
            return null;
        const row = rows[0];
        if (Date.now() > row.expiresAt.getTime()) {
            this.debug('缓存过期，删除记录', { key });
            await this.ctx.database.remove(TABLE, { key });
            return null;
        }
        try {
            return this.decode(row);
        }
        catch {
            this.debug('缓存记录反序列化失败，删除记录', { key });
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
            mergedVideo: ''
        };
        let reusedPreviousMedia = false;
        if (this.cfg.cache.cacheMedia && this.hasStorageService()) {
            const canReusePrevious = Boolean(previous
                && Number.isFinite(previous.expiresAt)
                && previous.expiresAt - Date.now() > MIN_REUSE_TTL_MS);
            const prevImages = canReusePrevious
                ? new Map((previous?.cached.images || []).map((item) => [item.source, item]))
                : undefined;
            const prevCommentImages = canReusePrevious
                ? new Map((previous?.cached.commentImages || []).map((item) => [item.source, item]))
                : undefined;
            const imageResult = await this.downloadMany(result.images, 'image', prevImages);
            cached.images = imageResult.items;
            if (imageResult.reused)
                reusedPreviousMedia = true;
            const commentImageResult = await this.downloadMany(extractBilibiliCommentImageUrls(result), 'comment-image', prevCommentImages);
            cached.commentImages = commentImageResult.items;
            if (commentImageResult.reused)
                reusedPreviousMedia = true;
            if (cached.commentImages.length) {
                const needDescribe = new Set(cached.commentImages
                    .filter((item) => !item.description)
                    .map((item) => item.source));
                if (needDescribe.size) {
                    const targets = extractBilibiliCommentImages(result)
                        .filter((item) => needDescribe.has(item.url));
                    const descs = await describeCommentImages(this.ctx, this.cfg, targets);
                    cached.commentImages = cached.commentImages.map((item) => ({
                        ...item,
                        description: item.description || descs.get(item.source) || ''
                    }));
                }
            }
            if (mergeAudio && result.platform === 'bilibili' && result.videos[0] && result.audios[0]) {
                const merged = await this.mergeFromSources(result.videos[0], result.audios[0]);
                if (merged) {
                    cached.mergedVideo = merged;
                }
                else {
                    cached.videos = (await this.downloadMany(result.videos, 'video')).items;
                    cached.audios = (await this.downloadMany(result.audios, 'audio')).items;
                }
            }
            else {
                cached.videos = (await this.downloadMany(result.videos, 'video')).items;
                cached.audios = (await this.downloadMany(result.audios, 'audio')).items;
            }
        }
        else if (this.cfg.cache.cacheMedia && !this.warnedStorageUnavailable) {
            this.warnedStorageUnavailable = true;
            this.ctx.logger.debug('未启用 V2 文件存储，保留原始媒体链接。');
        }
        const now = Date.now();
        const freshExpiresAt = now + this.cfg.cache.ttlSeconds * 1000;
        const expiresAt = reusedPreviousMedia && previous && Number.isFinite(previous.expiresAt)
            ? Math.min(freshExpiresAt, previous.expiresAt)
            : freshExpiresAt;
        const compact = compactResult(result);
        const record = {
            key,
            createdAt: now,
            expiresAt,
            result: compact,
            cached
        };
        this.cfg.signal?.throwIfAborted();
        const extra = result.extra;
        const missingExpectedVideo = Boolean(extra?.['hasVideo'] && !extra?.['videoDeferred'] && !result.videos.length);
        if (!missingExpectedVideo
            && expiresAt > Date.now()
            && (!this.cfg.cache.cacheMedia || !this.hasStorageService() || this.isMediaCacheComplete(result, cached, mergeAudio))) {
            const keys = Array.from(new Set([key, ...(extraKeys || [])].filter(Boolean)));
            const rows = keys.map((k) => this.encode({ ...record, key: k }));
            try {
                await this.ctx.database.upsert(TABLE, rows, ['key']);
            }
            catch {
                this.cfg.signal?.throwIfAborted();
                this.ctx.logger.warn('缓存写入失败，保留本次解析与已下载媒体。');
            }
        }
        return record;
    }
    async cleanupExpired() {
        this.debug('开始清理过期缓存');
        await this.ctx.database.remove(TABLE, {
            expiresAt: { $lt: new Date() }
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
                    description: typeof item.description === 'string' ? item.description : ''
                })) : [],
                videos: Array.isArray(parsedCached.videos) ? parsedCached.videos : [],
                audios: Array.isArray(parsedCached.audios) ? parsedCached.audios : [],
                mergedVideo: typeof parsedCached.mergedVideo === 'string' ? parsedCached.mergedVideo : ''
            }
        };
    }
    async downloadMany(urls, kind, reuse) {
        const out = Array.from({ length: urls.length }, () => null);
        let index = 0;
        let reused = false;
        const concurrency = Math.min(this.cfg.mediaDownloadConcurrency, urls.length);
        await Promise.all(Array.from({ length: concurrency }, async () => {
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
                try {
                    const item = await this.download(url, `${kind}-${current + 1}`);
                    if (item)
                        out[current] = item;
                }
                catch (err) {
                    this.cfg.signal?.throwIfAborted();
                    this.ctx.logger.warn(String(err));
                }
            }
        }));
        return {
            items: out.filter((item) => item !== null),
            reused
        };
    }
    async download(url, base) {
        if (!this.hasStorageService())
            return null;
        const payload = await this.fetchWithinLimit(url, `cache-${base}`);
        if (!payload)
            return null;
        if (base.startsWith('audio-') && !['audio/mpeg', 'audio/wav'].includes(payload.contentType)) {
            const mp3 = await this.convertAudio(payload.buffer);
            if (mp3) {
                payload.buffer = mp3;
                payload.contentType = 'audio/mpeg';
            }
        }
        const ext = payload.contentType === 'audio/mpeg' ? '.mp3' : guessExt(url, payload.contentType);
        const mimeType = normalizeMediaMimeType(payload.contentType, ext);
        const file = await this.ctx.chatluna_storage.createTempFile(payload.buffer, `${base}${ext}`, { expireHours: this.ttlHours(), mimeType: mimeType || 'application/octet-stream' });
        return {
            source: url,
            stored: 'storage://' + file.id,
            mimeType,
            size: payload.buffer.length
        };
    }
    async fetchWithinLimit(url, tag = 'media') {
        const ac = new AbortController();
        const start = Date.now();
        const timer = setTimeout(() => ac.abort(), this.cfg.timeoutSeconds * 1000);
        try {
            const maxEncoded = this.cfg.cache.maxMediaMB * 1024 * 1024;
            const maxRaw = Math.floor((maxEncoded * 3) / 4);
            const res = await fetchMedia(url, {
                signal: this.cfg.signal ? AbortSignal.any([this.cfg.signal, ac.signal]) : ac.signal,
                headers: { referer: (isXhsMedia(url) ? 'https://www.xiaohongshu.com/' : 'https://www.bilibili.com/'),
                    'user-agent': this.cfg.xiaohongshu.userAgent }
            });
            if (!res.ok) {
                const host = getHost(url);
                await res.body?.cancel();
                this.ctx.logger.warn(`媒体下载失败(${tag})：HTTP ${res.status}${host ? ` (${host})` : ''}`);
                this.debug('媒体下载响应异常', {
                    tag,
                    host,
                    status: res.status,
                    costMs: Date.now() - start,
                    url
                });
                return null;
            }
            const len = Number(res.headers.get('content-length') || 0);
            if (len > maxRaw) {
                await res.body?.cancel();
                this.debug('媒体下载已跳过（响应头大小超限）', {
                    url,
                    len,
                    maxRaw
                });
                return null;
            }
            const buffer = await readLimited(res, maxRaw);
            this.debug('媒体下载成功并准备入库存储', {
                url,
                size: buffer.length
            });
            return {
                buffer,
                contentType: res.headers.get('content-type') || ''
            };
        }
        catch (err) {
            this.cfg.signal?.throwIfAborted();
            const host = getHost(url);
            this.ctx.logger.warn(`媒体下载失败(${tag})：${err instanceof Error ? err.message : String(err)}`);
            this.debug('媒体下载失败详情', {
                tag,
                host,
                timeoutSeconds: this.cfg.timeoutSeconds,
                costMs: Date.now() - start,
                err: String(err),
                url
            });
            return null;
        }
        finally {
            clearTimeout(timer);
        }
    }
    ttlHours() {
        return Math.max(1, Math.ceil(this.cfg.cache.ttlSeconds / 3600));
    }
    async mergeFromSources(videoUrl, audioUrl) {
        if (!this.hasStorageService())
            return '';
        try {
            const video = await this.fetchWithinLimit(videoUrl, 'merge-video');
            if (!video)
                return '';
            const audio = await this.fetchWithinLimit(audioUrl, 'merge-audio');
            if (!audio)
                return '';
            const merged = await this.mergeMp4(video.buffer, audio.buffer);
            if (!merged)
                return '';
            const temp = await this.ctx.chatluna_storage.createTempFile(merged, 'merged.mp4', { expireHours: this.ttlHours(), mimeType: 'video/mp4' });
            return 'storage://' + temp.id;
        }
        catch (err) {
            this.cfg.signal?.throwIfAborted();
            this.ctx.logger.warn(`媒体合并失败：${err instanceof Error ? err.message : String(err)}`);
            this.debug('媒体合并失败详情', { videoUrl, audioUrl, err: String(err) });
            return '';
        }
    }
    hasStorageService() {
        return typeof this.ctx.chatluna_storage?.createTempFile === 'function';
    }
    isMediaCacheComplete(result, cached, mergeAudio) {
        const hasAllSources = (sources, items) => {
            if (!sources.length)
                return true;
            const got = new Set(items.map((item) => item.source));
            return sources.every((url) => got.has(url));
        };
        if (!hasAllSources(result.images, cached.images)) {
            return false;
        }
        const needMerged = Boolean(mergeAudio
            && result.platform === 'bilibili'
            && result.videos[0]
            && result.audios[0]);
        if (needMerged) {
            if (cached.mergedVideo) {
                return true;
            }
            return hasAllSources(result.videos, cached.videos)
                && hasAllSources(result.audios, cached.audios);
        }
        return hasAllSources(result.videos, cached.videos)
            && hasAllSources(result.audios, cached.audios);
    }
    async convertAudio(input) {
        const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'chatluna-smr-audio-'));
        const source = path.join(tmp, 'source.m4a');
        const output = path.join(tmp, 'audio.mp3');
        const maxBytes = Math.floor(this.cfg.cache.maxMediaMB * 1024 * 1024 * 0.75);
        try {
            await fs.writeFile(source, input);
            await promisify(execFile)('ffmpeg', [
                '-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-i', source,
                '-vn', '-map', '0:a:0', '-codec:a', 'libmp3lame', '-b:a', '96k', '-fs', String(maxBytes), output
            ], { timeout: this.cfg.timeoutSeconds * 1000, signal: this.cfg.signal });
            const size = (await fs.stat(output)).size;
            if (size > 0 && size < maxBytes)
                return await fs.readFile(output);
        }
        catch {
            this.cfg.signal?.throwIfAborted();
        }
        finally {
            await fs.rm(tmp, { recursive: true, force: true });
        }
    }
    async mergeMp4(video, audio) {
        const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'chatluna-smr-'));
        const videoFile = path.join(tmp, 'video.mp4');
        const audioFile = path.join(tmp, 'audio.m4a');
        const outFile = path.join(tmp, 'merged.mp4');
        try {
            await fs.writeFile(videoFile, video);
            await fs.writeFile(audioFile, audio);
            await promisify(execFile)('ffmpeg', [
                '-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-i', videoFile,
                '-protocol_whitelist', 'file', '-f', 'mov', '-i', audioFile, '-map', '0:v:0', '-map', '1:a:0',
                '-c:v', 'copy', '-c:a', 'aac', '-shortest', outFile
            ], { timeout: this.cfg.timeoutSeconds * 1000, signal: this.cfg.signal });
            if ((await fs.stat(outFile)).size * 4 / 3 > this.cfg.cache.maxMediaMB * 1024 * 1024)
                return null;
            return await fs.readFile(outFile);
        }
        catch {
            this.cfg.signal?.throwIfAborted();
            this.debug('FFmpeg 合并失败');
            return null;
        }
        finally {
            await fs.rm(tmp, { recursive: true, force: true });
        }
    }
    debug(message, payload) {
        if (!this.cfg.debug)
            return;
        if (payload == null) {
            this.ctx.logger.debug(message);
            return;
        }
        this.ctx.logger.debug(message, payload);
    }
}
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
function extractBilibiliCommentImages(result) {
    if (result.platform !== 'bilibili' || !result.extra || typeof result.extra !== 'object') {
        return [];
    }
    const extra = result.extra;
    const out = [];
    const pushImages = (entry) => {
        if (!entry || typeof entry !== 'object') {
            return;
        }
        const item = entry;
        const text = String(item.content || '');
        const images = item.images;
        if (!Array.isArray(images)) {
            return;
        }
        for (const image of images) {
            if (typeof image === 'string' && image) {
                out.push({ url: image, text });
            }
        }
    };
    pushImages(extra.pinnedComment);
    if (Array.isArray(extra.hotComments)) {
        for (const item of extra.hotComments) {
            pushImages(item);
        }
    }
    return [...new Map(out.map((item) => [item.url, item])).values()];
}
function extractBilibiliCommentImageUrls(result) {
    if (result.platform !== 'bilibili' || !result.extra || typeof result.extra !== 'object') {
        return [];
    }
    const extra = result.extra;
    const out = [];
    const pushImages = (entry) => {
        if (!entry || typeof entry !== 'object') {
            return;
        }
        const images = entry.images;
        if (!Array.isArray(images)) {
            return;
        }
        for (const image of images) {
            if (typeof image === 'string' && image) {
                out.push(image);
            }
        }
    };
    pushImages(extra.pinnedComment);
    if (Array.isArray(extra.hotComments)) {
        for (const item of extra.hotComments) {
            pushImages(item);
        }
    }
    return Array.from(new Set(out));
}
function guessExt(url, ct) {
    const pathname = (() => {
        try {
            return new URL(url).pathname;
        }
        catch {
            return '';
        }
    })();
    const fromPath = path.extname(pathname);
    if (fromPath)
        return fromPath;
    if (ct.includes('image/jpeg'))
        return '.jpg';
    if (ct.includes('image/png'))
        return '.png';
    if (ct.includes('image/webp'))
        return '.webp';
    if (ct.includes('video/mp4'))
        return '.mp4';
    if (ct.includes('audio/mp4'))
        return '.m4a';
    if (ct.includes('audio/mpeg'))
        return '.mp3';
    return '.bin';
}
function normalizeMediaMimeType(contentType, ext) {
    const normalized = contentType.split(';')[0].trim().toLowerCase();
    if (normalized && normalized !== 'application/octet-stream' && normalized !== 'binary/octet-stream') {
        return normalized;
    }
    switch (ext.toLowerCase()) {
        case '.jpg':
        case '.jpeg':
            return 'image/jpeg';
        case '.png':
            return 'image/png';
        case '.webp':
            return 'image/webp';
        case '.gif':
            return 'image/gif';
        case '.avif':
            return 'image/avif';
        case '.mp4':
            return 'video/mp4';
        case '.m4a':
            return 'audio/mp4';
        case '.mp3':
            return 'audio/mpeg';
        case '.wav':
            return 'audio/wav';
        default:
            return normalized;
    }
}
function getHost(url) {
    try {
        return new URL(url).host;
    }
    catch {
        return '';
    }
}
function isXhsMedia(url) {
    return /(?:^|\.)(?:xhscdn|xiaohongshu)\.com$/i.test(new URL(url).hostname);
}
