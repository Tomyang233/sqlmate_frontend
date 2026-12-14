import type { EvidencePayload, RunOption, StreamEvent } from './types'

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''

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

export async function fetchEvidenceRuns(): Promise<RunOption[]> {
  const body = await getJson<{ runs: RunOption[] }>('/api/evidence/runs')
  return body.runs
}

export function fetchEvidence(runId: string, baselineRunId: string | null): Promise<EvidencePayload> {
  const params = new URLSearchParams({ run_id: runId })
  if (baselineRunId) params.set('baseline_run_id', baselineRunId)
  return getJson<EvidencePayload>(`/api/evidence?${params.toString()}`)
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`)
  if (!response.ok) {
    let detail = `HTTP ${response.status}`
    try {
      const body = (await response.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // 非 JSON 响应：保留状态码
    }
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
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok || !response.body) {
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
