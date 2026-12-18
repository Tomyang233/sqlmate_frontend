import type { EvidenceIndex, EvidencePayload, MetaPayload, RunOption, StreamEvent } from './types'
import { captureError, newRequestId } from './telemetry'

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''
const STATIC_BUILD = (import.meta.env.VITE_EVIDENCE_STATIC as string | undefined) === '1'
const EVIDENCE_BASE = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/evidence`

export interface EvidenceSource {
  runs: RunOption[]
  generatedAt: string | null
  static: boolean
}

let staticEvidence = STATIC_BUILD

export function evidenceStaticBuild(): boolean {
  return STATIC_BUILD
}

interface AskBody {
  question: string
  session_id: string | null
  customer_unique_id: string | null
}

interface AnswerBody {
  session_id: string
  slot: string
  option_id: string
}

export function streamAsk(body: AskBody, onEvent: (event: StreamEvent) => void, signal?: AbortSignal) {
  return stream('/api/ask', body, onEvent, signal)
}

export function streamAnswer(body: AnswerBody, onEvent: (event: StreamEvent) => void, signal?: AbortSignal) {
  return stream('/api/answer', body, onEvent, signal)
}

export async function fetchEvidenceSource(): Promise<EvidenceSource> {
  if (!staticEvidence) {
    try {
      const body = await getJson<{ runs: RunOption[] }>('/api/evidence/runs')
      return { runs: body.runs, generatedAt: null, static: false }
    } catch (error) {
      // 静态托管或后端不可用时回退到导出快照；快照缺失时把两条错误都带上。
      staticEvidence = true
      try {
        const index = await getJson<EvidenceIndex>(`${EVIDENCE_BASE}/index.json`)
        return { runs: index.runs, generatedAt: index.generated_at, static: true }
      } catch {
        throw new Error(
          `${error instanceof Error ? error.message : String(error)}；` +
            '本地也没有静态证据快照，先运行 scripts/export_evidence.py 导出',
        )
      }
    }
  }
  const index = await getJson<EvidenceIndex>(`${EVIDENCE_BASE}/index.json`)
  return { runs: index.runs, generatedAt: index.generated_at, static: true }
}

export function fetchMeta(): Promise<MetaPayload> {
  return getJson<MetaPayload>('/api/meta')
}

export function fetchEvidence(runId: string, baselineRunId: string | null): Promise<EvidencePayload> {
  if (staticEvidence) {
    const name = baselineRunId ? `${runId}__vs__${baselineRunId}` : runId
    return getJson<EvidencePayload>(`${EVIDENCE_BASE}/runs/${name}.json`)
  }
  const params = new URLSearchParams({ run_id: runId })
  if (baselineRunId) params.set('baseline_run_id', baselineRunId)
  return getJson<EvidencePayload>(`/api/evidence?${params.toString()}`)
}

async function getJson<T>(path: string): Promise<T> {
  const requestId = newRequestId()
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'X-Request-ID': requestId },
  })
  if (!response.ok) {
    let detail = `HTTP ${response.status}`
    try {
      const body = (await response.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // 非 JSON 响应：保留状态码
    }
    captureError(new Error(detail), requestId)
    throw new Error(detail)
  }
  return (await response.json()) as T
}

async function stream(
  path: string,
  body: unknown,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const requestId = newRequestId()
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Request-ID': requestId },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok || !response.body) {
    captureError(new Error(`HTTP ${response.status}`), requestId)
    throw new Error(`HTTP ${response.status}`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    buffer += decoder.decode(chunk.value, { stream: true })
    let boundary = buffer.indexOf('\n\n')
    while (boundary >= 0) {
      parseFrame(buffer.slice(0, boundary), onEvent)
      buffer = buffer.slice(boundary + 2)
      boundary = buffer.indexOf('\n\n')
    }
  }
  if (buffer.trim()) parseFrame(buffer, onEvent)
}

function parseFrame(raw: string, onEvent: (event: StreamEvent) => void): void {
  let event = 'message'
  const dataLines: string[] = []
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
  }
  if (dataLines.length === 0) return
  try {
    const data = JSON.parse(dataLines.join('\n')) as StreamEvent['data']
    onEvent({ event, data } as unknown as StreamEvent)
  } catch {
    // 心跳或半帧：忽略，等待下一个完整帧
  }
}
