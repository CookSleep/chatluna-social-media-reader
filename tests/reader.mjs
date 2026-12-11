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
    let seq = 0
    const stored = []
    const storage = {
        async createTempFile(buffer, name, opts) {
            const id = `file-${++seq}`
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

test('视频二次确认 Schema 策略与条件阈值默认值', () => {
    const def = Config({})
    assert.equal(def.tool.videoConfirmMode, 'duration')
    assert.equal(def.tool.videoConfirmThresholdSeconds, 600)

    const always = Config({ tool: { videoConfirmMode: 'always' } })
    assert.equal(always.tool.videoConfirmMode, 'always')
    assert.equal(always.tool.videoConfirmThresholdSeconds, undefined)

    const never = Config({ tool: { videoConfirmMode: 'never' } })
    assert.equal(never.tool.videoConfirmMode, 'never')
    assert.equal(never.tool.videoConfirmThresholdSeconds, undefined)

    const custom = Config({ tool: { videoConfirmMode: 'duration', videoConfirmThresholdSeconds: 300 } })
    assert.equal(custom.tool.videoConfirmMode, 'duration')
    assert.equal(custom.tool.videoConfirmThresholdSeconds, 300)
})

test('B 站短链预取消与跨平台重定向不产生多余请求', async t => {
    const tool = await setup()
    const abortFetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('预取消不应发起请求') })
    await assert.rejects(tool.run({ url: 'https://b23.tv/demo' }, { signal: AbortSignal.abort() }), { name: 'AbortError' })
    assert.equal(abortFetch.mock.callCount(), 0)

    abortFetch.mock.restore()
    const redirectFetch = t.mock.method(globalThis, 'fetch', async () => Response.redirect('https://example.org/evil'))
    await assert.rejects(tool.run({ url: 'https://b23.tv/demo' }, { signal: new AbortController().signal }), /不支持的域名/)
    assert.equal(redirectFetch.mock.callCount(), 1)
})

test('B 站长视频二次确认：首次跳过取流与注入，二次确认复用封面且不续期过期时间，完整缓存下未确认仍拦截', async t => {
    const coverUrl = 'https://i0.hdslb.com/bfs/archive/long-cover.jpg'
    const mp4Url = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/long-16.mp4'
    let seq = 0
    const stored = []
    const storage = {
        async createTempFile(buffer, name, opts) {
            const id = `file-${++seq}`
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

    const calls = []
    t.mock.method(globalThis, 'fetch', async (input) => {
        const url = String(input)
        calls.push(url)
        if (url.includes('/x/web-interface/view/detail/tag')) return Response.json({ code: 0, data: [] })
        if (url.includes('/x/web-interface/view?')) {
            return Response.json({
                code: 0,
                data: {
                    bvid: 'BV17x411w7KC', aid: 170001, cid: 279786, title: '长视频测试', desc: '简介',
                    owner: { name: 'UP主' }, pic: coverUrl, duration: 900,
                    pages: [{ cid: 279786, duration: 900 }],
                    stat: { view: 100, like: 10, coin: 1, favorite: 2, share: 3, danmaku: 4, reply: 5 }
                }
            })
        }
        if (url.includes('/x/web-interface/nav')) {
            return Response.json({
                code: 0,
                data: {
                    wbi_img: {
                        img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                        sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png'
                    }
                }
            })
        }
        if (url.includes('/x/player/')) {
            return Response.json({ code: 0, data: { quality: 16, format: 'mp4', durl: [{ url: mp4Url, size: 1024 }] } })
        }
        if (url === coverUrl) return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
        if (url === mp4Url) return new Response(new Uint8Array([4, 5, 6, 7]), { status: 200, headers: { 'content-type': 'video/mp4' } })
        throw new Error(`unexpected fetch: ${url}`)
    })

    // 首次未确认（使用 av 链接，验证 av->BV 规范别名也能命中复用）
    const notes1 = []
    const res1 = await tool.run(
        { url: 'https://www.bilibili.com/video/av170001' },
        { signal: new AbortController().signal, note: m => notes1.push(m) }
    )
    assert.equal(res1.video, undefined)
    assert.equal(res1.videoConfirmationRequired, true)
    assert.match(res1.videoNotice, /00:15:00/)
    assert.equal(calls.some(u => u.includes('/x/player/')), false)
    assert.equal(stored.length, 1)
    assert.deepEqual(notes1[0].content.map(item => item.mediaType), ['image/jpeg'])

    // 把缓存过期时间调早以验证二次确认复用封面时不会续期超过旧 expiresAt
    const originalExpires = new Date(Date.now() + 3600_000)
    for (const row of db.values()) {
        row.expiresAt = originalExpires
    }

    // 二次确认（改用返回结果中的 BV 链接）
    calls.length = 0
    stored.length = 0
    const notes2 = []
    const res2 = await tool.run(
        { url: res1.url, confirmVideo: true },
        { signal: new AbortController().signal, note: m => notes2.push(m) }
    )
    assert.equal(res2.video, 'storage://file-2')
    assert.equal(res2.videoConfirmationRequired, undefined)
    assert.equal(calls.some(u => u.includes('/x/player/')), true)
    assert.equal(calls.includes(coverUrl), false, '二次确认应复用封面不重复下载')
    assert.equal(stored.length, 1)
    assert.deepEqual(notes2[0].content.map(item => item.mediaType), ['image/jpeg', 'video/mp4'])
    for (const row of db.values()) {
        assert.ok(row.expiresAt.getTime() <= originalExpires.getTime(), '复用旧临时文件时不得续期 expiresAt')
    }

    // 完整缓存存在后，再次未确认调用仍不注入视频且 0 网络请求
    calls.length = 0
    const notes3 = []
    const res3 = await tool.run(
        { url: res1.url },
        { signal: new AbortController().signal, note: m => notes3.push(m) }
    )
    assert.equal(calls.length, 0)
    assert.equal(res3.video, undefined)
    assert.equal(res3.videoConfirmationRequired, true)
    assert.deepEqual(notes3[0].content.map(item => item.mediaType), ['image/jpeg'])

    // 原始 av 别名键也已同步升级为完整缓存，确认调用 0 网络请求
    calls.length = 0
    const res4 = await tool.run(
        { url: 'https://www.bilibili.com/video/av170001', confirmVideo: true },
        { signal: new AbortController().signal, note() {} }
    )
    assert.equal(calls.length, 0)
    assert.equal(res4.video, 'storage://file-2')
})

test('B 站多 P 按当前分 P 时长判断，边界 600s 自动注入，always/never 策略生效', async t => {
    const mp4Url = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/p2-16.mp4'
    let requestedCid = ''
    t.mock.method(globalThis, 'fetch', async (input) => {
        const url = String(input)
        if (url.includes('/x/web-interface/view/detail/tag')) return Response.json({ code: 0, data: [] })
        if (url.includes('/x/web-interface/view?')) {
            return Response.json({
                code: 0,
                data: {
                    bvid: 'BV17x411w7KC', aid: 170001, cid: 111, title: '多P测试', desc: '简介',
                    owner: { name: 'UP主' }, pic: 'https://i0.hdslb.com/bfs/archive/cover.jpg', duration: 1800,
                    pages: [{ cid: 111, duration: 1200 }, { cid: 222, duration: 600 }],
                    stat: { view: 1, like: 1, coin: 1, favorite: 1, share: 1, danmaku: 1, reply: 1 }
                }
            })
        }
        if (url.includes('/x/web-interface/nav')) {
            return Response.json({
                code: 0,
                data: {
                    wbi_img: {
                        img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                        sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png'
                    }
                }
            })
        }
        if (url.includes('/x/player/')) {
            requestedCid = new URL(url).searchParams.get('cid') || ''
            return Response.json({ code: 0, data: { quality: 16, format: 'mp4', durl: [{ url: mp4Url, size: 1024 }] } })
        }
        throw new Error(`unexpected fetch: ${url}`)
    })

    // p=2 恰好 600s（虽然全合集 1800s），不触发二次确认且应使用 p=2 的 cid=222
    const toolDuration = await setup()
    const notesP2 = []
    const resP2 = await toolDuration.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC?p=2' },
        { signal: new AbortController().signal, note: m => notesP2.push(m) }
    )
    assert.equal(requestedCid, '222')
    assert.equal(resP2.duration, '00:10:00')
    assert.equal(resP2.video, mp4Url)
    assert.equal(resP2.videoConfirmationRequired, undefined)

    // always 模式连 600s 也要求二次确认
    const toolAlways = await setup({ tool: { videoConfirmMode: 'always' } })
    const resAlways = await toolAlways.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC?p=2' },
        { signal: new AbortController().signal, note() {} }
    )
    assert.equal(resAlways.video, undefined)
    assert.equal(resAlways.videoConfirmationRequired, true)

    // never 模式 1200s (p=1) 也直接自动注入
    const toolNever = await setup({ tool: { videoConfirmMode: 'never' } })
    const resNever = await toolNever.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC?p=1' },
        { signal: new AbortController().signal, note() {} }
    )
    assert.equal(resNever.video, mp4Url)
    assert.equal(resNever.videoConfirmationRequired, undefined)
})

test('小红书长视频二次确认与 xhslink.com 短链缓存键对齐，且不误输出图文相册', async t => {
    const cover = 'https://sns-img-bd.xhscdn.com/xhs-cover.jpg'
    const videoUrl = 'https://sns-video-bd.xhscdn.com/xhs-long.mp4'
    const canonical = 'https://www.xiaohongshu.com/discovery/item/601a87f50000000001000b08'
    const xhsVideoHtml = '<script>window.__INITIAL_STATE__=' + JSON.stringify({
        note: {
            noteDetailMap: {
                '601a87f50000000001000b08': {
                    note: {
                        title: '小红书长视频',
                        desc: '12分钟视频',
                        user: { nickname: '作者' },
                        imageList: [{ urlDefault: cover }],
                        video: { capa: { duration: 720 }, consumer: { originVideoKey: 'xhs-long.mp4' } }
                    }
                }
            }
        }
    }) + '</script>'

    const storage = {
        seq: 0,
        async createTempFile(_buf, name) { return { id: `xhs-${++this.seq}-${name}` } }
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
    await apply(ctx, Config({ cache: { enabled: true, cacheMedia: true, maxMediaMB: 20 }, xiaohongshu: { maxRetries: 1 } }))

    const calls = []
    let shortLinkUa = ''
    t.mock.method(globalThis, 'fetch', async (input, init) => {
        const url = String(input)
        calls.push(url)
        if (url === 'https://xhslink.com/a/longdemo') {
            shortLinkUa = new Headers(init?.headers).get('user-agent') || ''
            return Response.redirect(canonical)
        }
        if (url === canonical) return new Response(xhsVideoHtml, { status: 200, headers: { 'content-type': 'text/html' } })
        if (url === cover) return new Response(new Uint8Array([1, 2]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
        if (url === videoUrl) return new Response(new Uint8Array([3, 4]), { status: 200, headers: { 'content-type': 'video/mp4' } })
        throw new Error(`unexpected fetch: ${url}`)
    })

    const notes1 = []
    const res1 = await tool.run(
        { url: 'https://xhslink.com/a/longdemo' },
        { signal: new AbortController().signal, note: m => notes1.push(m) }
    )
    assert.ok(shortLinkUa.includes('Mozilla/5.0'), '短链展开应携带浏览器 User-Agent')
    assert.equal(calls.filter(u => u === canonical).length, 1, '展开 xhslink 后不得重复 GET 目标笔记页')
    assert.equal(res1.url, canonical)
    assert.equal(res1.duration, '00:12:00')
    assert.equal(res1.video, undefined)
    assert.equal(res1.resources, undefined)
    assert.equal(res1.videoConfirmationRequired, true)
    assert.deepEqual(notes1[0].content.map(item => item.mediaType), ['image/jpeg'])

    // 用返回的规范链接二次确认，应命中同一个缓存键并复用封面
    calls.length = 0
    const notes2 = []
    const res2 = await tool.run(
        { url: res1.url, confirmVideo: true },
        { signal: new AbortController().signal, note: m => notes2.push(m) }
    )
    assert.ok(res2.video.startsWith('storage://'))
    assert.equal(calls.includes(cover), false, 'xhslink 短链与规范链应共享缓存并复用封面')
    assert.deepEqual(notes2[0].content.map(item => item.mediaType), ['image/jpeg', 'video/mp4'])
})

test('b23.tv 随机短码不误判为 av/BV，且跳出短链后立即停止不拉取 B 站网页 HTML', async t => {
    const mp4Url = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/short-16.mp4'
    const targetPage = 'https://www.bilibili.com/video/BV17x411w7KC?spm_id_from=333'
    const calls = []
    t.mock.method(globalThis, 'fetch', async (input) => {
        const url = String(input)
        calls.push(url)
        if (url === 'https://b23.tv/av9xK2m' || url === 'https://b23.tv/short?tok=abv1234567890xyz') {
            return Response.redirect(targetPage)
        }
        if (url === targetPage) {
            throw new Error('跳出短链后不应再 GET B 站目标网页')
        }
        if (url.includes('/x/web-interface/view/detail/tag')) return Response.json({ code: 0, data: [] })
        if (url.includes('/x/web-interface/view?')) {
            return Response.json({
                code: 0,
                data: {
                    bvid: 'BV17x411w7KC', aid: 170001, cid: 279786, title: '短码测试', desc: '简介',
                    owner: { name: 'UP主' }, pic: 'https://i0.hdslb.com/bfs/archive/cover.jpg', duration: 60,
                    pages: [{ cid: 279786, duration: 60 }],
                    stat: { view: 1, like: 1, coin: 1, favorite: 1, share: 1, danmaku: 1, reply: 1 }
                }
            })
        }
        if (url.includes('/x/web-interface/nav')) {
            return Response.json({
                code: 0,
                data: {
                    wbi_img: {
                        img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                        sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png'
                    }
                }
            })
        }
        if (url.includes('/x/player/')) {
            return Response.json({ code: 0, data: { quality: 16, format: 'mp4', durl: [{ url: mp4Url, size: 1024 }] } })
        }
        throw new Error(`unexpected fetch: ${url}`)
    })

    const tool = await setup()
    for (const shortUrl of ['https://b23.tv/av9xK2m', 'https://b23.tv/short?tok=abv1234567890xyz']) {
        calls.length = 0
        const res = await tool.run({ url: shortUrl }, { signal: new AbortController().signal, note() {} })
        assert.equal(res.url, 'https://www.bilibili.com/video/BV17x411w7KC')
        assert.equal(calls.includes(shortUrl), true, `短链 ${shortUrl} 应执行重定向展开`)
        assert.equal(calls.includes(targetPage), false, '跳出短链后不得再请求目标页面 HTML')
    }
})

test('老缓存兼容、临近过期不复用临时文件，以及二次确认复用评论图描述不重复调模型', async t => {
    const coverUrl = 'https://i0.hdslb.com/bfs/archive/c-cover.jpg'
    const commentImgUrl = 'https://i0.hdslb.com/bfs/new_dyn/comment-pic.jpg'
    const mp4Url = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/c-16.mp4'
    let seq = 0
    let aiCalls = 0
    const storageFiles = new Map()
    const storage = {
        async createTempFile(buffer, name, opts) {
            const id = `f-${++seq}`
            storageFiles.set(id, { buffer, type: opts?.mimeType || 'image/jpeg' })
            return { id }
        },
        async readFile(id) {
            return storageFiles.get(id)
        }
    }
    const ai = {
        chat() {
            return {
                async bind() {
                    return {
                        async *call() {
                            aiCalls += 1
                            yield { type: 'block-end', block: { type: 'text', text: '评论图片描述内容' } }
                        }
                    }
                }
            }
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
        get(name) {
            if (name === 'chatluna_storage') return storage
            if (name === 'ai') return ai
            return undefined
        },
        logger: { warn() {}, debug() {} }
    }
    const cfg = Config({
        cache: { enabled: true, cacheMedia: true, maxMediaMB: 20 },
        bilibili: { parseComments: true, describeCommentImages: true },
        commentImageService: { model: 'test:vision' }
    })
    await apply(ctx, cfg)

    const calls = []
    t.mock.method(globalThis, 'fetch', async (input) => {
        const url = String(input)
        calls.push(url)
        if (url.includes('/x/web-interface/view/detail/tag')) return Response.json({ code: 0, data: [] })
        if (url.includes('/x/web-interface/view?')) {
            return Response.json({
                code: 0,
                data: {
                    bvid: 'BV17x411w7KC', aid: 170001, cid: 279786, title: '评论图复用测试', desc: '简介',
                    owner: { name: 'UP主' }, pic: coverUrl, duration: 900,
                    pages: [{ cid: 279786, duration: 900 }],
                    stat: { view: 1, like: 1, coin: 1, favorite: 1, share: 1, danmaku: 1, reply: 1 }
                }
            })
        }
        if (url.includes('/x/web-interface/nav')) {
            return Response.json({
                code: 0,
                data: {
                    wbi_img: {
                        img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                        sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png'
                    }
                }
            })
        }
        if (url.includes('/x/v2/reply/wbi/main')) {
            return Response.json({
                code: 0,
                data: {
                    replies: [{
                        rpid: 1,
                        content: { message: '看图', pictures: [{ img_src: commentImgUrl }] },
                        like: 10,
                        rcount: 1
                    }]
                }
            })
        }
        if (url.includes('/x/player/')) {
            return Response.json({ code: 0, data: { quality: 16, format: 'mp4', durl: [{ url: mp4Url, size: 1024 }] } })
        }
        if (url === coverUrl || url === commentImgUrl) {
            return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
        }
        if (url === mp4Url) {
            return new Response(new Uint8Array([4, 5, 6]), { status: 200, headers: { 'content-type': 'video/mp4' } })
        }
        throw new Error(`unexpected fetch: ${url}`)
    })

    // 首次未确认：下载封面与评论图并调用 1 次 VLM
    const res1 = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC' },
        { signal: new AbortController().signal, note() {} }
    )
    assert.equal(res1.videoConfirmationRequired, true)
    assert.equal(aiCalls, 1)
    assert.match(res1.hotComments[0].images[0], /评论图片描述内容/)

    // 二次确认：复用封面与评论图描述，不重复调用 VLM
    calls.length = 0
    const res2 = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC', confirmVideo: true },
        { signal: new AbortController().signal, note() {} }
    )
    assert.ok(res2.video.startsWith('storage://'))
    assert.equal(aiCalls, 1, '二次确认升级缓存时不应重复调用评论图多模态模型')
    assert.equal(calls.includes(commentImgUrl), false, '不应重复下载评论图')

    // 模拟老缓存（移除 extra.hasVideo / extra.videoDeferred）在未确认下仍被拦截
    for (const row of db.values()) {
        const parsed = JSON.parse(row.result)
        delete parsed.extra.hasVideo
        delete parsed.extra.videoDeferred
        row.result = JSON.stringify(parsed)
    }
    calls.length = 0
    const resLegacy = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC' },
        { signal: new AbortController().signal, note() {} }
    )
    assert.equal(calls.length, 0)
    assert.equal(resLegacy.video, undefined)
    assert.equal(resLegacy.videoConfirmationRequired, true)

    // 模拟临近过期的 deferred 缓存（剩余 10 秒 < 60 秒余量）：二次确认应重新下载而非复用即将过期文件
    for (const row of db.values()) {
        const parsed = JSON.parse(row.result)
        parsed.extra.videoDeferred = true
        parsed.videos = []
        row.result = JSON.stringify(parsed)
        row.expiresAt = new Date(Date.now() + 10_000)
    }
    calls.length = 0
    const before = Date.now()
    const resNearExpiry = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC', confirmVideo: true },
        { signal: new AbortController().signal, note() {} }
    )
    assert.ok(resNearExpiry.video.startsWith('storage://'))
    assert.equal(calls.includes(coverUrl), true, '临近过期时应重新下载封面而非复用')
    for (const row of db.values()) {
        assert.ok(row.expiresAt.getTime() > before + 60_000, '重新下载后应获得新的完整有效期')
    }
})

test('移动端 .html、混合大小写 Bv 与含非法百分号短链均正确规范化', async t => {
    const mp4Url = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/m-16.mp4'
    const calls = []
    t.mock.method(globalThis, 'fetch', async (input) => {
        const url = String(input)
        calls.push(url)
        if (url === 'https://b23.tv/short%2?tok=av12345') {
            return Response.redirect('https://www.bilibili.com/video/BV17x411w7KC')
        }
        if (url.includes('/x/web-interface/view/detail/tag')) return Response.json({ code: 0, data: [] })
        if (url.includes('/x/web-interface/view?')) {
            return Response.json({
                code: 0,
                data: {
                    bvid: 'BV17x411w7KC', aid: 170001, cid: 279786, title: '移动端链接测试', desc: '简介',
                    owner: { name: 'UP主' }, pic: 'https://i0.hdslb.com/bfs/archive/cover.jpg', duration: 60,
                    pages: [{ cid: 279786, duration: 60 }],
                    stat: { view: 1, like: 1, coin: 1, favorite: 1, share: 1, danmaku: 1, reply: 1 }
                }
            })
        }
        if (url.includes('/x/web-interface/nav')) {
            return Response.json({
                code: 0,
                data: {
                    wbi_img: {
                        img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                        sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png'
                    }
                }
            })
        }
        if (url.includes('/x/player/')) {
            return Response.json({ code: 0, data: { quality: 16, format: 'mp4', durl: [{ url: mp4Url, size: 1024 }] } })
        }
        throw new Error(`unexpected fetch: ${url}`)
    })

    const tool = await setup()
    for (const inputUrl of [
        'https://m.bilibili.com/video/BV17x411w7KC.html',
        'https://m.bilibili.com/video/av170001.html',
        'https://www.bilibili.com/video/Bv17x411w7KC',
        'https://b23.tv/short%2?tok=av12345'
    ]) {
        const res = await tool.run({ url: inputUrl }, { signal: new AbortController().signal, note() {} })
        assert.equal(res.url, 'https://www.bilibili.com/video/BV17x411w7KC')
        assert.equal(res.video, mp4Url)
    }
    assert.equal(calls.includes('https://b23.tv/short%2?tok=av12345'), true, '非法百分号短链仍应走短链展开而不误取 query 中的 av12345')
})

test('playurl 瞬时失败不污染延迟缓存，upsert 失败保留本次媒体，策略切换与 debug 脱敏生效', async t => {
    const coverUrl = 'https://i0.hdslb.com/bfs/archive/p-cover.jpg'
    const mp4Url = 'https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/p-16.mp4'
    let failPlayurl = false
    let failUpsert = false
    let seq = 0
    const storage = {
        async createTempFile(_buf, name) { return { id: `p-${++seq}-${name}` } }
    }
    const db = new Map()
    let tool
    const ctx = {
        transform: { element() {} },
        tools: { define(value) { tool = value } },
        model: { extend() {} },
        database: {
            async get(_t, { key }) { return db.has(key) ? [db.get(key)] : [] },
            async upsert(_t, rows) {
                if (failUpsert) throw new Error('db write error')
                for (const row of rows) db.set(row.key, row)
            },
            async remove(_t, query) { if (query.key) db.delete(query.key) }
        },
        interval() {},
        chatluna_storage: storage,
        get(name) { return name === 'chatluna_storage' ? storage : undefined },
        logger: { warn() {}, debug() {} }
    }

    t.mock.method(globalThis, 'fetch', async (input) => {
        const url = String(input)
        if (url.includes('/x/web-interface/view/detail/tag')) return Response.json({ code: 0, data: [] })
        if (url.includes('/x/web-interface/view?')) {
            return Response.json({
                code: 0,
                data: {
                    bvid: 'BV17x411w7KC', aid: 170001, cid: 279786, title: '异常与策略切换', desc: '简介',
                    owner: { name: 'UP主' }, pic: coverUrl, duration: 900,
                    pages: [{ cid: 279786, duration: 900 }],
                    stat: { view: 1, like: 1, coin: 1, favorite: 1, share: 1, danmaku: 1, reply: 1 }
                }
            })
        }
        if (url.includes('/x/web-interface/nav')) {
            return Response.json({
                code: 0,
                data: {
                    wbi_img: {
                        img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                        sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png'
                    }
                }
            })
        }
        if (url.includes('/x/player/')) {
            if (failPlayurl) throw new Error('playurl temporary failure')
            return Response.json({ code: 0, data: { quality: 16, format: 'mp4', durl: [{ url: mp4Url, size: 1024 }] } })
        }
        if (url === coverUrl) return new Response(new Uint8Array([1, 2]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
        if (url === mp4Url) return new Response(new Uint8Array([3, 4]), { status: 200, headers: { 'content-type': 'video/mp4' } })
        throw new Error(`unexpected fetch: ${url}`)
    })

    // 1) always 模式下首次延迟缓存
    await apply(ctx, Config({ debug: true, cache: { enabled: true, cacheMedia: true, maxMediaMB: 20 }, tool: { videoConfirmMode: 'always' } }))
    const res1 = await tool.run({ url: 'https://www.bilibili.com/video/BV17x411w7KC' }, { signal: new AbortController().signal, note() {} })
    assert.equal(res1.videoConfirmationRequired, true)
    assert.equal(res1.debug.videoSuppressed, true)
    assert.equal(res1.debug.cachedResources.videos, null)

    // 2) confirmVideo: true 遇到 playurl 瞬时失败：不应覆盖原有 deferred 缓存
    failPlayurl = true
    const resFail = await tool.run({ url: 'https://www.bilibili.com/video/BV17x411w7KC', confirmVideo: true }, { signal: new AbortController().signal, note() {} })
    assert.equal(resFail.video, undefined)
    for (const row of db.values()) {
        assert.equal(JSON.parse(row.result).extra.videoDeferred, true, '取流失败不应覆盖原有 videoDeferred 缓存')
    }

    // 3) 切换为 never 模式且 playurl 恢复、同时模拟 upsert 失败：应自动补拉视频并保留本次已下载媒体
    failPlayurl = false
    failUpsert = true
    await apply(ctx, Config({ debug: true, cache: { enabled: true, cacheMedia: true, maxMediaMB: 20 }, tool: { videoConfirmMode: 'never' } }))
    const notesNever = []
    const resNever = await tool.run(
        { url: 'https://www.bilibili.com/video/BV17x411w7KC' },
        { signal: new AbortController().signal, note: m => notesNever.push(m) }
    )
    assert.ok(resNever.video.startsWith('storage://'), 'upsert 失败时仍应返回本次已下载视频')
    assert.deepEqual(notesNever[0].content.map(item => item.mediaType), ['image/jpeg', 'video/mp4'])

    // 4) 正常落库完整缓存后切回 always 模式：debug 下依然拦截且不泄露缓存视频链接
    failUpsert = false
    await tool.run({ url: 'https://www.bilibili.com/video/BV17x411w7KC' }, { signal: new AbortController().signal, note() {} })
    await apply(ctx, Config({ debug: true, cache: { enabled: true, cacheMedia: true, maxMediaMB: 20 }, tool: { videoConfirmMode: 'always' } }))
    const resAlwaysAfter = await tool.run({ url: 'https://www.bilibili.com/video/BV17x411w7KC' }, { signal: new AbortController().signal, note() {} })
    assert.equal(resAlwaysAfter.video, undefined)
    assert.equal(resAlwaysAfter.videoConfirmationRequired, true)
    assert.equal(resAlwaysAfter.debug.videoSuppressed, true)
    assert.equal(resAlwaysAfter.debug.cachedResources.videos, null)
    assert.equal(resAlwaysAfter.debug.cachedResources.mergedVideo, '')
})
