import * as Sentry from '@sentry/react'

// 构建期注入：未配置 DSN 时整个模块退化为空操作，不发起任何上报。
const DSN = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim() ?? ''
const ENV = (import.meta.env.VITE_SQLMATE_ENV as string | undefined)?.trim() || 'dev'
const RELEASE = (import.meta.env.VITE_SQLMATE_RELEASE as string | undefined)?.trim() || 'local'

let enabled = false

export function initTelemetry(): boolean {
  if (!DSN) return false
  Sentry.init({
    dsn: DSN,
    environment: ENV,
    release: RELEASE,
    tracesSampleRate: 0,
    beforeSend(event) {
      // 请求体可能包含用户问题全文：只保留去参 URL，其余一律丢弃。
      const url = event.request?.url
      if (event.request && url) {
        event.request = { url: url.split('?')[0] }
      }
      return event
    },
  })
  enabled = true
  return true
}

/** 生成与后端同一格式的 request_id，便于前后端按同一 id 关联。 */
export function newRequestId(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function captureError(error: unknown, requestId: string): void {
  if (!enabled) return
  Sentry.withScope((scope) => {
    scope.setTag('request_id', requestId)
    Sentry.captureException(error)
  })
}
