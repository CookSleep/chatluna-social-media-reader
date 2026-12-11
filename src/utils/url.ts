import type { SocialPlatform } from '../types.js'

const domains: Record<SocialPlatform, string[]> = {
    bilibili: ['bilibili.com', 'b23.tv', 'bili22.cn', 'bili23.cn', 'bili33.cn', 'bili2233.cn'],
    xiaohongshu: ['xiaohongshu.com', 'xhslink.com', 'www.rednote.com']
}
const bilibiliShortDomains = ['b23.tv', 'bili22.cn', 'bili23.cn', 'bili33.cn', 'bili2233.cn']
const xiaohongshuShortDomains = ['xhslink.com']
const mediaDomains = ['hdslb.com', 'bilivideo.com', 'bilivideo.cn', 'biliimg.com', 'xhscdn.com', 'xiaohongshu.com', 'akamaized.net']
const DEFAULT_REDIRECT_UA =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

const BVID_SEGMENT_RE = /^BV[0-9a-zA-Z]{10}$/i
const AVID_SEGMENT_RE = /^av(\d+)$/i
const BVID_BOUNDED_RE = /(?:^|[^a-zA-Z0-9])(BV[0-9a-zA-Z]{10})(?=$|[^a-zA-Z0-9])/i
const AVID_BOUNDED_RE = /(?:^|[^a-zA-Z0-9])av(\d+)(?=$|[^a-zA-Z0-9])/i

function allowed(url: URL, hosts: string[]) {
    const hostname = url.hostname.toLowerCase()
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port &&
        hosts.some(host => hostname === host || hostname.endsWith('.' + host))
}
export function isBilibiliShortUrl(raw: string) {
    try { return allowed(new URL(raw), bilibiliShortDomains) } catch { return false }
}
export function isXiaohongshuShortUrl(raw: string) {
    try { return allowed(new URL(raw), xiaohongshuShortDomains) } catch { return false }
}
export function isShortUrl(raw: string, platform: SocialPlatform) {
    return platform === 'bilibili' ? isBilibiliShortUrl(raw) : isXiaohongshuShortUrl(raw)
}
function normalizeBvid(value: string) {
    const text = value.trim()
    const exact = text.match(/^bv([0-9a-zA-Z]{10})$/i)
    if (exact) return `BV${exact[1]}`
    return text
}
export function extractBilibiliVideoId(input: string): { type: 'bv' | 'av'; value: string } | null {
    let parsed: URL
    try {
        parsed = new URL(input)
    } catch {
        const bvid = input.match(BVID_BOUNDED_RE)?.[1]
        if (bvid) return { type: 'bv', value: normalizeBvid(bvid) }
        const avid = input.match(AVID_BOUNDED_RE)?.[1]
        if (avid) return { type: 'av', value: avid }
        return null
    }

    const queryBvid = parsed.searchParams.get('bvid')?.trim() || ''
    if (BVID_SEGMENT_RE.test(queryBvid)) {
        return { type: 'bv', value: normalizeBvid(queryBvid) }
    }
    const queryAid = parsed.searchParams.get('aid')?.trim() || ''
    if (/^\d+$/.test(queryAid)) {
        return { type: 'av', value: queryAid }
    }

    let pathname = parsed.pathname || ''
    try {
        pathname = decodeURIComponent(pathname)
    } catch {
        // ignore malformed percent-encoding
    }
    const segments = pathname.split('/').filter(Boolean)

    if (isBilibiliShortUrl(input)) {
        const candidate = segments.length === 1
            ? segments[0]
            : segments.length === 2 && segments[0].toLowerCase() === 'video'
                ? segments[1]
                : ''
        if (BVID_SEGMENT_RE.test(candidate)) {
            return { type: 'bv', value: normalizeBvid(candidate) }
        }
        const avMatch = candidate.match(AVID_SEGMENT_RE)
        if (avMatch?.[1]) {
            return { type: 'av', value: avMatch[1] }
        }
        return null
    }

    const stripHtml = (seg: string) => seg.replace(/\.html?$/i, '')
    const videoIdx = segments.findIndex((seg) => seg.toLowerCase() === 'video')
    if (videoIdx >= 0 && segments[videoIdx + 1]) {
        const seg = stripHtml(segments[videoIdx + 1])
        if (BVID_SEGMENT_RE.test(seg)) {
            return { type: 'bv', value: normalizeBvid(seg) }
        }
        const avMatch = seg.match(AVID_SEGMENT_RE)
        if (avMatch?.[1]) {
            return { type: 'av', value: avMatch[1] }
        }
    }

    for (const rawSeg of segments) {
        const seg = stripHtml(rawSeg)
        if (BVID_SEGMENT_RE.test(seg)) {
            return { type: 'bv', value: normalizeBvid(seg) }
        }
        const avMatch = seg.match(AVID_SEGMENT_RE)
        if (avMatch?.[1]) {
            return { type: 'av', value: avMatch[1] }
        }
    }
    return null
}
export function hasBilibiliVideoId(input: string) {
    return extractBilibiliVideoId(input) !== null
}
export function toCanonicalBilibiliUrl(input: string) {
    const videoId = extractBilibiliVideoId(input)
    if (!videoId) {
        return input
    }

    let p = 1
    try {
        const url = new URL(input)
        const qp = Number(url.searchParams.get('p') || 1)
        if (Number.isInteger(qp) && qp > 0) {
            p = qp
        }
    } catch {
        // ignore
    }

    const slug = videoId.type === 'bv' ? videoId.value : `av${videoId.value}`
    return p > 1
        ? `https://www.bilibili.com/video/${slug}?p=${p}`
        : `https://www.bilibili.com/video/${slug}`
}
export function toCanonicalXiaohongshuUrl(input: string) {
    try {
        const url = new URL(input)
        const m = url.pathname.match(/\/(?:discovery\/item|explore)\/([0-9a-zA-Z]+)/)
        if (!m?.[1]) {
            return input
        }

        const token = url.searchParams.get('xsec_token') || ''
        const canonical = new URL(`https://www.xiaohongshu.com/discovery/item/${m[1]}`)
        if (token) {
            canonical.searchParams.set('xsec_token', token)
            canonical.searchParams.set('xsec_source', 'pc_user')
        }
        return canonical.toString()
    } catch {
        return input
    }
}
export function normalizeInputUrl(raw: string) {
    const candidate = raw.match(/https?:\/\/[^\s]+/i)?.[0]
    try { return candidate ? new URL(candidate).href : '' } catch { return '' }
}
export function detectPlatform(raw: string): SocialPlatform | null {
    try {
        const url = new URL(raw)
        if (allowed(url, domains.bilibili)) return 'bilibili'
        if (allowed(url, domains.xiaohongshu)) return 'xiaohongshu'
    } catch {}
    return null
}
async function fetchAllowed(input: string, options: RequestInit, hosts: string[]) {
    let url = new URL(input)
    for (let n = 0; n < 8; n++) {
        if (!allowed(url, hosts)) throw new Error('链接指向不支持的域名。')
        const response = await fetch(url, { ...options, redirect: 'manual' })
        const location = response.headers.get('location')
        if (![301, 302, 303, 307, 308].includes(response.status) || !location) return response
        await response.body?.cancel()
        url = new URL(location, url)
    }
    throw new Error('链接重定向次数过多。')
}
export function isMediaUrl(raw: string) {
    try { return allowed(new URL(raw), mediaDomains) } catch { return false }
}
export function fetchMedia(input: string, options: RequestInit) {
    return fetchAllowed(input, options, mediaDomains)
}
export function fetchPost(input: string, options: RequestInit) {
    const platform = detectPlatform(input)
    if (!platform) throw new Error('不支持该平台链接。')
    return fetchAllowed(input, options, domains[platform])
}
export async function resolveRedirect(
    input: string,
    timeout: number,
    signal?: AbortSignal,
    userAgent?: string
) {
    const platform = detectPlatform(input)
    if (!platform) throw new Error('不支持该平台链接。')
    const hosts = domains[platform]
    const limit = AbortSignal.timeout(timeout)
    const combinedSignal = signal ? AbortSignal.any([limit, signal]) : limit
    let url = new URL(input)
    for (let n = 0; n < 8; n++) {
        if (!allowed(url, hosts)) throw new Error('链接指向不支持的域名。')
        const response = await fetch(url, {
            method: 'GET',
            redirect: 'manual',
            signal: combinedSignal,
            headers: {
                'user-agent': userAgent || DEFAULT_REDIRECT_UA
            }
        })
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (![301, 302, 303, 307, 308].includes(response.status) || !location) {
            return response.url || url.href
        }
        url = new URL(location, url)
        if (!allowed(url, hosts)) throw new Error('链接指向不支持的域名。')
        if (!isShortUrl(url.href, platform)) {
            return url.href
        }
    }
    throw new Error('链接重定向次数过多。')
}
export async function readLimited(response: Response, maxBytes: number): Promise<Buffer<ArrayBuffer>> {
    const chunks: Buffer[] = []
    let size = 0
    const reader = response.body?.getReader()
    if (!reader) throw new Error('空响应。')
    try {
        for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            size += value.byteLength
            if (size > maxBytes) throw new Error('响应超过大小上限。')
            chunks.push(Buffer.from(value))
        }
        return Buffer.concat(chunks)
    } finally { await reader.cancel(); reader.releaseLock() }
}
