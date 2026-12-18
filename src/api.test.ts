import { beforeEach, describe, expect, it, vi } from 'vitest'

// 避免测试触发 Sentry 与真实 request_id；只验证 SSE 解析与回退分支。
vi.mock('./telemetry', () => ({
  newRequestId: () => 'test-request-id',
  captureError: () => undefined,
}))

const encoder = new TextEncoder()

function sseResponse(pieces: Uint8Array[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(piece)
      controller.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function loadApi() {
  vi.resetModules()
  return import('./api')
}

beforeEach(() => {
  vi.unstubAllGlobals()
})

describe('SSE 解析', () => {
  it('跨分片拼帧，包含被截断的多字节字符', async () => {
    const frames =
      'event: phase\ndata: {"session_id":"s1","phase":"生成 SQL"}\n\n' +
      'event: turn\ndata: {"session_id":"s1","turn":1}\n\n'
    const bytes = encoder.encode(frames)
    // 切在「生」字的 UTF-8 中间，验证 TextDecoder 的流式解码。
    const cut = encoder.encode('event: phase\ndata: {"session_id":"s1","phase":"生').length - 1
    const fetchMock = vi
      .fn()
      .mockResolvedValue(sseResponse([bytes.slice(0, cut), bytes.slice(cut)]))
    vi.stubGlobal('fetch', fetchMock)

    const api = await loadApi()
    const events: Array<{ event: string; data: Record<string, unknown> }> = []
    await api.streamAsk(
      { question: '最近一个月订单数', session_id: null, customer_unique_id: null },
      (event) => events.push(event as { event: string; data: Record<string, unknown> }),
    )

    expect(events.map((item) => item.event)).toEqual(['phase', 'turn'])
    expect(events[0].data).toMatchObject({ session_id: 's1', phase: '生成 SQL' })
    expect(events[1].data).toMatchObject({ turn: 1 })

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toMatchObject({ question: '最近一个月订单数' })
  })

  it('心跳注释帧不产生事件', async () => {
    const frames = ': keep-alive\n\nevent: result\ndata: {"session_id":"s1","rows":1}\n\n'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse([encoder.encode(frames)])))

    const api = await loadApi()
    const events: string[] = []
    await api.streamAnswer({ session_id: 's1', slot: 'time_range', option_id: 'last_30d' }, (event) =>
      events.push(event.event),
    )

    expect(events).toEqual(['result'])
  })

  it('非法 JSON 或半帧不抛错也不产生事件', async () => {
    const frames = 'event: phase\ndata: {not-json}\n\n'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse([encoder.encode(frames)])))

    const api = await loadApi()
    const events: string[] = []
    await api.streamAsk({ question: 'q', session_id: 's1', customer_unique_id: null }, (event) =>
      events.push(event.event),
    )

    expect(events).toEqual([])
  })

  it('非 2xx 直接抛 HTTP 状态码，不消费流', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 500 })))

    const api = await loadApi()
    await expect(
      api.streamAsk({ question: 'q', session_id: null, customer_unique_id: null }, () => undefined),
    ).rejects.toThrow('HTTP 500')
  })
})

describe('证据页数据源', () => {
  it('后端可用时走 /api/evidence/runs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ runs: [{ run_id: 'r1' }] })),
    )

    const api = await loadApi()
    const source = await api.fetchEvidenceSource()

    expect(source.static).toBe(false)
    expect(source.runs).toEqual([{ run_id: 'r1' }])
  })

  it('后端不可用时回退静态快照，并沿用快照的 run 命名', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(jsonResponse({ runs: [{ run_id: 'r1' }], generated_at: '2026-12-18T10:00:00+08:00' }))
      .mockResolvedValueOnce(jsonResponse({ run_id: 'r1' }))
    vi.stubGlobal('fetch', fetchMock)

    const api = await loadApi()
    const source = await api.fetchEvidenceSource()

    expect(source).toEqual({
      runs: [{ run_id: 'r1' }],
      generatedAt: '2026-12-18T10:00:00+08:00',
      static: true,
    })

    await api.fetchEvidence('r1', 'r0')
    expect(fetchMock.mock.calls[2][0]).toBe('/evidence/runs/r1__vs__r0.json')
  })

  it('后端与静态快照都不可用时提示先导出', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce(
        jsonResponse({ detail: 'missing index' }, 404),
      ),
    )

    const api = await loadApi()
    await expect(api.fetchEvidenceSource()).rejects.toThrow('先运行 scripts/export_evidence.py')
  })

  it('错误响应中的 detail 透出为异常信息', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ detail: '会话不存在' }, 404)))

    const api = await loadApi()
    await expect(api.fetchMeta()).rejects.toThrow('会话不存在')
  })
})
