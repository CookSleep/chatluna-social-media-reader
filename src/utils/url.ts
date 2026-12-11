import { SocialPlatform } from '../types'

const DOMAINS: Record<SocialPlatform, string[]> = {
    bilibili: ['bilibili.com', 'b23.tv', 'bili22.cn', 'bili23.cn', 'bili33.cn', 'bili2233.cn'],
    xiaohongshu: ['xiaohongshu.com', 'xhslink.com', 'www.rednote.com']
}

const BILIBILI_SHORT_DOMAINS = [
    'b23.tv',
    'bili22.cn',
    'bili23.cn',
    'bili33.cn',
    'bili2233.cn'
]

const XIAOHONGSHU_SHORT_DOMAINS = ['xhslink.com']

const DEFAULT_REDIRECT_UA =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

const BVID_SEGMENT_RE = /^BV[0-9a-zA-Z]{10}$/i
const AVID_SEGMENT_RE = /^av(\d+)$/i
const BVID_BOUNDED_RE = /(?:^|[^a-zA-Z0-9])(BV[0-9a-zA-Z]{10})(?=$|[^a-zA-Z0-9])/i
const AVID_BOUNDED_RE = /(?:^|[^a-zA-Z0-9])av(\d+)(?=$|[^a-zA-Z0-9])/i

function allowed(url: URL, hosts: string[]) {
    const hostname = url.hostname.toLowerCase()
    return (
        (url.protocol === 'https:' || url.protocol === 'http:')
        && !url.username
        && !url.password
        && !url.port
        && hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`))
    )
}

export function normalizeInputUrl(raw: string) {
    const match = raw.match(/https?:\/\/[^\s]+/i)
    const text = match ? match[0] : raw
    const value = text.trim()
    if (!value) return ''

    try {
        const url = new URL(value)
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
        return url.toString()
    } catch {
        return ''
    }
}

export function detectPlatform(url: string): SocialPlatform | null {
    try {
        const parsed = new URL(url)
        if (allowed(parsed, DOMAINS.xiaohongshu)) {
            return 'xiaohongshu'
        }
        if (allowed(parsed, DOMAINS.bilibili)) {
            return 'bilibili'
        }
        return null
    } catch {
        return null
    }
}

export function isBilibiliShortUrl(input: string) {
    try {
        return allowed(new URL(input), BILIBILI_SHORT_DOMAINS)
    } catch {
        return false
    }
}

export function isXiaohongshuShortUrl(input: string) {
    try {
        return allowed(new URL(input), XIAOHONGSHU_SHORT_DOMAINS)
    } catch {
        return false
    }
}

export function isShortUrl(input: string, platform: SocialPlatform) {
    return platform === 'bilibili' ? isBilibiliShortUrl(input) : isXiaohongshuShortUrl(input)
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

export async function resolveRedirect(
    input: string,
    timeoutMs: number,
    userAgent?: string
) {
    const platform = detectPlatform(input)
    if (!platform) {
        throw new Error('不支持该平台链接。')
    }

    const hosts = DOMAINS[platform]
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    try {
        let url = new URL(input)
        for (let hop = 0; hop < 8; hop++) {
            if (!allowed(url, hosts)) {
                throw new Error('链接指向不支持的域名。')
            }
            const res = await fetch(url, {
                method: 'GET',
                redirect: 'manual',
                signal: ac.signal,
                headers: {
                    'user-agent': userAgent || DEFAULT_REDIRECT_UA
                }
            })
            const location = res.headers.get('location')
            await res.body?.cancel().catch(() => {})
            if (![301, 302, 303, 307, 308].includes(res.status) || !location) {
                return res.url || url.href
            }
            url = new URL(location, url)
            if (!allowed(url, hosts)) {
                throw new Error('链接指向不支持的域名。')
            }
            if (!isShortUrl(url.href, platform)) {
                return url.href
            }
        }
        throw new Error('链接重定向次数过多。')
    } catch (err) {
        if (
            err instanceof Error
            && (err.message === '链接指向不支持的域名。' || err.message === '链接重定向次数过多。')
        ) {
            throw err
        }
        throw new Error(`短链解析失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
        clearTimeout(timer)
    }
}
