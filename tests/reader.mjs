import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Config, apply } from 'chatluna-plugin-social-media-reader'

async function setup(overrides = {}, transforms = new Map()) {
    let tool
    const db = new Map()
    const ctx = {
        transform: { element(type, handler) { transforms.set(type, handler) } },
        tools: { define(value) { tool = value } }, model: { extend() {} },
        database: {
            async get(_t, { key }) { return db.has(key) ? [db.get(key)] : [] },
            async upsert(_t, rows) { for (const row of rows) db.set(row.key, row) },
            async remove(_t, query) { if (query.key) db.delete(query.key) }
        },
        interval() {},
        get() { return undefined }, logger: { warn() {}, debug() {} }
    }
    await apply(ctx, Config({ cache: { enabled: false }, xiaohongshu: { maxRetries: 1 }, ...overrides }))
    return tool
}

const share = 'https://www.xiaohongshu.com/explore/601a87f50000000001000a07'
const image = 'https://sns-img-bd.xhscdn.com/test.jpg'
const note = { title: '图文测试', desc: '正文', user: { nickname: '作者' }, imageList: [{ urlDefault: image }] }
const html = '<script>window.__INITIAL_STATE__=' + JSON.stringify({ note: { noteDetailMap: { ['601a87f50000000001000a07']: { note }, other: { note: { title: '错误笔记' } } } } }) + '</script>'
test('读取指定笔记的正文和图片附件', async t => {
    const request = t.mock.method(globalThis, 'fetch', async () => new Response(html))
    const tool = await setup()
    const notes = []
    const result = await tool.run({ url: share }, { signal: new AbortController().signal, note: m => notes.push(m) })
    assert.equal(result.author, '作者')
    assert.equal(result.content, '正文')
    assert.equal(notes[0].content[0].data.url, image)
    assert.equal(request.mock.callCount(), 1)
})

test('关闭工具后不注册工具', async () => {
    assert.equal(await setup({ tool: { enabled: false } }), undefined)
})

test('停用的平台、相似域名和已取消的调用均不发请求', async t => {
    const tool = await setup({ bilibili: { enabled: false } })
    const request = t.mock.method(globalThis, 'fetch', () => { throw Error('不应产生请求') })
    for (const url of ['https://bilibili.com.example.org/video/test', 'https://www.bilibili.com/video/BV17x411w7KC']) {
        await assert.rejects(tool.run({ url }, {}), /不受支持或该平台已停用/)
    }
    await assert.rejects(tool.run({ url: share }, { signal: AbortSignal.abort() }), { name: 'AbortError' })
    assert.equal(request.mock.callCount(), 0)
})

test('工具拒绝跨平台短链跳转', async t => {
    const tool = await setup()
    const request = t.mock.method(globalThis, 'fetch', async () => Response.redirect('https://example.org/post'))
    await assert.rejects(tool.run({ url: 'https://xhslink.com/a/demo' }, {}), /不支持的域名/)
    assert.equal(request.mock.callCount(), 1)
})

test('分享卡片按两行格式展示，预览只使用卡片自身的内容', async t => {
    const handlers = new Map()
    await setup({}, handlers)
    const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('卡片预览不应发起请求'))
    const bilibili = 'https://b23.tv/demo'
    const json = JSON.stringify({ meta: { detail_1: { title: '哔哩哔哩', desc: '视频标题', qqdocurl: bilibili } } })
    assert.equal(handlers.get('onebot:json')({ attrs: { data: json } }).text, '【视频标题-哔哩哔哩】\n' + bilibili)
    for (const data of [
        { fields: { title: '笔记', url: share } },
        { kv: [{ key: '#TITLE#', value: '笔记' }, { key: '#LINK#', value: share }] }
    ]) {
        assert.equal(handlers.get('qq:json')({ attrs: { data } }).text, '【笔记-小红书】\n' + share)
    }
    const xml = '<msg url="' + share + '" brief="分享"><item><title>笔记标题</title></item></msg>'
    assert.equal(handlers.get('onebot:xml')({ attrs: { data: xml } }).text, '【笔记标题-小红书】\n' + share)
    assert.equal(handlers.get('qq:share')({ attrs: { title: '笔记', url: share } }).text, '【笔记-小红书】\n' + share)
    assert.equal(handlers.get('onebot:share')({ attrs: { title: '其它', url: 'https://example.com' } }), undefined)
    assert.equal(fetch.mock.callCount(), 0)
})

function bilibiliBaseMocks(playHandler) {
    const view = {
        code: 0,
        data: {
            bvid: 'BV17x411w7KC', aid: 170001, cid: 279786, title: '测试视频', desc: '简介',
            owner: { name: 'UP主' }, pic: 'https://i0.hdslb.com/bfs/archive/cover.jpg', duration: 60,
            stat: { view: 100, like: 10, coin: 1, favorite: 2, share: 3, danmaku: 4, reply: 5 }
        }
    }
    const nav = {
        code: 0,
        data: {
            wbi_img: {
                img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png'
            }
        }
    }
    return async (input) => {
        const url = String(input)
        if (url.includes('/x/web-interface/view/detail/tag')) return Response.json({ code: 0, data: [] })
        if (url.includes('/x/web-interface/view?')) return Response.json(view)
        if (url.includes('/x/web-interface/nav')) return Response.json(nav)
        if (url.includes('/x/player/')) return playHandler(new URL(url))
        return playHandler(new URL(url))
    }
}

test('B 站默认直出单段 MP4：过滤非白名单 PCDN 主链，并在 octet-stream 下仍以 video/mp4 附加', async t => {
    const coverUrl = 'https://i0.hdslb.com/bfs/archive/cover.jpg'
    const pcdnUrl = 'https://123.mcdn.bilivideo.cn:4483/upgcxcode/demo-1-16.mp4'
    const backupMp4 = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo-1-16.mp4'
    const stored = []
    const storage = {
        async createTempFile(buffer, name, opts) {
            const id = `file-${stored.length + 1}`
            stored.push({ id, name, opts, size: buffer.length })
            return { id }
        }
    }
    const db = new Map()
    let tool
    const ctx = {
        transform: { element() {} },
        tools: { define(value) { tool = value } },
        model: { extend() {} },
        database: {
            async get(_t, { key }) { return db.has(key) ? [db.get(key)] : [] },
            async upsert(_t, rows) { for (const row of rows) db.set(row.key, row) },
            async remove(_t, query) { if (query.key) db.delete(query.key) }
        },
        interval() {},
        chatluna_storage: storage,
        get(name) { return name === 'chatluna_storage' ? storage : undefined },
        logger: { warn() {}, debug() {} }
    }
    await apply(ctx, Config({ cache: { enabled: true, cacheMedia: true, maxMediaMB: 20 } }))

    const seenFnvals = []
    t.mock.method(globalThis, 'fetch', bilibiliBaseMocks((url) => {
        if (url.pathname.includes('/x/player/')) {
            seenFnvals.push(url.searchParams.get('fnval'))
            return Response.json({
                code: 0,
                data: {
                    quality: 16,
                    format: 'mp4',
                    durl: [{ url: pcdnUrl, backup_url: [backupMp4], size: 1024 }]
                }
            })
        }
        if (url.href === coverUrl) {
            return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
        }
        if (url.href === backupMp4) {
            return new Response(new Uint8Array([4, 5, 6, 7]), { status: 200, headers: { 'content-type': 'application/octet-stream' } })
        }
        throw new Error(`unexpected fetch: ${url.href}`)
    }))

    const notes = []
    const result = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC' },
        { signal: new AbortController().signal, note: m => notes.push(m) }
    )
    assert.deepEqual(seenFnvals, ['1'])
    assert.equal(result.video, 'storage://file-2')
    assert.equal(result.videoResources, undefined)
    assert.equal(stored[1].opts.mimeType, 'video/mp4')
    assert.equal(notes.length, 1)
    assert.deepEqual(
        notes[0].content.map(item => [item.mediaType, item.data.reference]),
        [['image/jpeg', 'storage://file-1'], ['video/mp4', 'storage://file-2']]
    )
})

test('B 站 720P 直出 MP4 超体积上限时自动降级为 360P', async t => {
    const mp4_720 = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo-1-64.mp4'
    const mp4_360 = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo-1-16.mp4'
    const requestedQns = []
    t.mock.method(globalThis, 'fetch', bilibiliBaseMocks((url) => {
        const qn = url.searchParams.get('qn')
        requestedQns.push(qn)
        if (qn === '64') {
            return Response.json({
                code: 0,
                data: { quality: 64, format: 'mp4720', durl: [{ url: mp4_720, size: 30 * 1024 * 1024 }] }
            })
        }
        return Response.json({
            code: 0,
            data: { quality: 16, format: 'mp4', durl: [{ url: mp4_360, size: 5 * 1024 * 1024 }] }
        })
    }))

    const tool = await setup({ cache: { enabled: true, cacheMedia: true, maxMediaMB: 20 }, bilibili: { videoQuality: 720 } })
    const notes = []
    const result = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC' },
        { signal: new AbortController().signal, note: m => notes.push(m) }
    )
    assert.deepEqual(requestedQns, ['64', '16'])
    assert.equal(result.video, mp4_360)
    assert.equal(notes[0].content.find(item => item.mediaType === 'video/mp4')?.data.url, mp4_360)
})

test('B 站 fnval=1 为多段或非 MP4 时回退 DASH 分离流', async t => {
    const dashVideo = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo-1-30032.m4s'
    const dashAudio = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo-1-30216.m4s'
    const seenFnvals = []
    t.mock.method(globalThis, 'fetch', bilibiliBaseMocks((url) => {
        const fnval = url.searchParams.get('fnval')
        seenFnvals.push(fnval)
        if (fnval === '1') {
            return Response.json({
                code: 0,
                data: {
                    quality: 16,
                    format: 'flv',
                    durl: [
                        { url: 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/part1.flv', size: 1000 },
                        { url: 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/part2.flv', size: 1000 }
                    ]
                }
            })
        }
        return Response.json({
            code: 0,
            data: {
                dash: {
                    video: [{ id: 16, height: 360, codecid: 7, bandwidth: 100000, baseUrl: dashVideo }],
                    audio: [{ id: 30216, bandwidth: 64000, baseUrl: dashAudio }]
                }
            }
        })
    }))

    const tool = await setup()
    const result = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC' },
        { signal: new AbortController().signal, note() {} }
    )
    assert.ok(seenFnvals.includes('1') && seenFnvals.includes('16'))
    assert.equal(result.video, undefined)
    assert.deepEqual(result.videoResources, { video: dashVideo, audio: dashAudio })
})

test('B 站兼容旧配置 videoQuality=480：直出 MP4 请求 qn=16，单段 FLV 回退 DASH 请求 qn=32', async t => {
    const dashVideo = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo-1-30032.m4s'
    const dashAudio = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo-1-30216.m4s'
    const calls = []
    t.mock.method(globalThis, 'fetch', bilibiliBaseMocks((url) => {
        const fnval = url.searchParams.get('fnval')
        const qn = url.searchParams.get('qn')
        calls.push([fnval, qn])
        if (fnval === '1') {
            return Response.json({
                code: 0,
                data: { quality: 16, format: 'flv', durl: [{ url: 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/only.flv', size: 1000 }] }
            })
        }
        return Response.json({
            code: 0,
            data: {
                dash: {
                    video: [{ id: 32, height: 480, codecid: 7, bandwidth: 200000, baseUrl: dashVideo }],
                    audio: [{ id: 30216, bandwidth: 64000, baseUrl: dashAudio }]
                }
            }
        })
    }))

    const tool = await setup({ bilibili: { videoQuality: 480 } })
    const result = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC' },
        { signal: new AbortController().signal, note() {} }
    )
    assert.ok(calls.some(([fnval, qn]) => fnval === '1' && qn === '16'))
    assert.ok(calls.some(([fnval, qn]) => fnval === '16' && qn === '32'))
    assert.deepEqual(result.videoResources, { video: dashVideo, audio: dashAudio })
})

test('媒体下载期间收到 AbortSignal 时立即中止且不输出下载失败告警', async t => {
    const ac = new AbortController()
    const warnings = []
    const storage = { async createTempFile() { throw new Error('不应入库') } }
    const db = new Map()
    let tool
    const ctx = {
        transform: { element() {} },
        tools: { define(value) { tool = value } },
        model: { extend() {} },
        database: {
            async get(_t, { key }) { return db.has(key) ? [db.get(key)] : [] },
            async upsert(_t, rows) { for (const row of rows) db.set(row.key, row) },
            async remove(_t, query) { if (query.key) db.delete(query.key) }
        },
        interval() {},
        chatluna_storage: storage,
        get(name) { return name === 'chatluna_storage' ? storage : undefined },
        logger: { warn(msg) { warnings.push(msg) }, debug() {} }
    }
    await apply(ctx, Config({ cache: { enabled: true, cacheMedia: true, maxMediaMB: 20 } }))

    t.mock.method(globalThis, 'fetch', bilibiliBaseMocks((url) => {
        if (url.pathname.includes('/x/player/')) {
            return Response.json({
                code: 0,
                data: { quality: 16, format: 'mp4', durl: [{ url: 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/demo-1-16.mp4', size: 1024 }] }
            })
        }
        ac.abort()
        const err = new Error('aborted')
        err.name = 'AbortError'
        throw err
    }))

    await assert.rejects(
        tool.run({ url: 'https://www.bilibili.com/video/BV17x411w7KC' }, { signal: ac.signal, note() {} }),
        { name: 'AbortError' }
    )
    assert.equal(warnings.length, 0)
})
