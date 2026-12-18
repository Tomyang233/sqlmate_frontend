import { useCallback, useEffect, useRef, useState } from 'react'
import { evidenceStaticBuild, fetchMeta, streamAnswer, streamAsk } from './api'
import { AssistantMessage } from './components/AssistantMessage'
import { EvidencePage } from './components/EvidencePage'
import type {
  AssistantData,
  ClarificationOption,
  ClarificationPayload,
  MetaPayload,
  StreamEvent,
} from './types'

type Route = 'chat' | 'evidence'

function routeFromHash(): Route {
  return window.location.hash.startsWith('#/evidence') ? 'evidence' : 'chat'
}

type ChatItem =
  | { kind: 'user'; id: string; text: string }
  | { kind: 'assistant'; id: string; data: AssistantData }

const SESSION_KEY = 'sqlmate.session'

let counter = 0
function newId(): string {
  counter += 1
  return `m${counter}`
}

function emptyAssistant(id: string, question: string): AssistantData {
  return {
    id,
    question,
    phase: null,
    result: null,
    table: null,
    chart: null,
    explain: null,
    clarify: null,
    answeredOption: null,
    error: null,
    status: 'running',
    needsClarification: false,
    terminatedReason: null,
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export default function App() {
  const staticSite = evidenceStaticBuild()
  const [items, setItems] = useState<ChatItem[]>([])
  const [sessionId, setSessionId] = useState<string | null>(() =>
    localStorage.getItem(SESSION_KEY),
  )
  const [customerId, setCustomerId] = useState('')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [route, setRoute] = useState<Route>(() => routeFromHash())
  const [meta, setMeta] = useState<MetaPayload | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    fetchMeta()
      .then((payload) => {
        if (alive) setMeta(payload)
      })
      .catch(() => {
        // 元信息拉取失败不阻断会话；页面只是不显示数据集口径提示
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [items])

  const updateAssistant = useCallback((id: string, patch: Partial<AssistantData>) => {
    setItems((prev) =>
      prev.map((item) =>
        item.kind === 'assistant' && item.id === id
          ? { ...item, data: { ...item.data, ...patch } }
          : item,
      ),
    )
  }, [])

  const handleEvent = useCallback(
    (id: string, event: StreamEvent) => {
      const sid = (event.data as { session_id?: string | null }).session_id
      if (sid) {
        setSessionId(sid)
        localStorage.setItem(SESSION_KEY, sid)
      }
      switch (event.event) {
        case 'phase':
          updateAssistant(id, { phase: event.data.phase })
          break
        case 'turn':
          updateAssistant(id, { result: event.data.result })
          break
        case 'result':
          updateAssistant(id, { table: event.data })
          break
        case 'explain':
          updateAssistant(id, { explain: event.data })
          break
        case 'chart':
          updateAssistant(id, { chart: event.data })
          break
        case 'clarification':
          updateAssistant(id, { clarify: event.data })
          break
        case 'done':
          updateAssistant(id, {
            status: 'done',
            needsClarification: event.data.needs_clarification,
            terminatedReason: event.data.terminated_reason,
          })
          break
        case 'error':
          updateAssistant(id, {
            status: 'error',
            error: event.data.message || event.data.code,
          })
          break
        default:
          break
      }
    },
    [updateAssistant],
  )

  const appendAssistant = useCallback((question: string): string => {
    const id = newId()
    setItems((prev) => [...prev, { kind: 'assistant', id, data: emptyAssistant(id, question) }])
    return id
  }, [])

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const question = draft.trim()
    if (!question || busy || staticSite) return
    setDraft('')
    setBusy(true)
    setItems((prev) => [...prev, { kind: 'user', id: newId(), text: question }])
    const assistantId = appendAssistant(question)
    try {
      await streamAsk(
        {
          question,
          session_id: sessionId,
          customer_unique_id: customerId.trim() || null,
        },
        (streamEvent) => handleEvent(assistantId, streamEvent),
      )
    } catch (error) {
      updateAssistant(assistantId, { status: 'error', error: errorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  const answer = async (
    assistantId: string,
    clarify: ClarificationPayload,
    option: ClarificationOption,
  ) => {
    if (!sessionId || busy) return
    updateAssistant(assistantId, { answeredOption: option.id })
    setBusy(true)
    const resumedId = appendAssistant(`已按「${option.label}」重新生成`)
    try {
      await streamAnswer(
        { session_id: sessionId, slot: clarify.slot, option_id: option.id },
        (streamEvent) => handleEvent(resumedId, streamEvent),
      )
    } catch (error) {
      updateAssistant(resumedId, { status: 'error', error: errorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <header className={route === 'evidence' ? 'header header-static' : 'header'}>
        <div className="header-inner">
          <div className="title-row">
            <div className="title">
              SQLMate 会话<span>问 → 生成 → 执行 → 表 / 图</span>
            </div>
            <nav className="nav">
              <a className={route === 'chat' ? 'active' : ''} href="#/chat">
                会话
              </a>
              <a className={route === 'evidence' ? 'active' : ''} href="#/evidence">
                能力证据
              </a>
            </nav>
          </div>
          {meta?.demo_trimmed && (
            <div className="boundary">
              <span className="boundary-tag">演示数据</span>
              {meta.note}
              {meta.snapshot_id ? `（快照 ${meta.snapshot_id}）` : ''}
            </div>
          )}
          {route === 'chat' && (
            <>
              {staticSite && (
                <div className="boundary">
                  <span className="boundary-tag">静态证据站</span>
                  当前站点只托管只读证据页；交互 Demo 需在本地一键启动，或用面试窗口的临时隧道地址打开。
                </div>
              )}
              <div className="boundary">
                <span className="boundary-tag">边界声明</span>
                当前仅接入 Olist 公开数据集，只能回答该数据集范围内的问题；SQL 与结论由模型生成，可能有误，不作为业务结论。
              </div>
              <div className="boundary">
                {meta?.session_persistent
                  ? '会话状态保存在服务端：刷新页面不重建对话记录，但同一会话的待确认澄清仍可由后台继续作答。'
                  : '会话状态只保存在当前服务进程：刷新页面会丢失对话，服务重启后需重新提问。'}
              </div>
            </>
          )}
        </div>
      </header>

      {route === 'evidence' ? (
        <EvidencePage />
      ) : (
        <>
          <main className="main">
            <div className="chat">
              {items.length === 0 && (
                <div className="empty">试着问：按月统计成交金额；或：各商品品类的销售额排名。</div>
              )}
              {items.map((item) =>
                item.kind === 'user' ? (
                  <div className="msg user" key={item.id}>
                    <div className="bubble">{item.text}</div>
                  </div>
                ) : (
                  <div className="msg assistant" key={item.id}>
                    <AssistantMessage
                      data={item.data}
                      disabled={busy}
                      onAnswer={(clarify, option) => answer(item.id, clarify, option)}
                    />
                  </div>
                ),
              )}
              <div ref={bottom} />
            </div>
          </main>

          <form className="composer" onSubmit={submit}>
            <div className="composer-inner">
              <textarea
                value={draft}
                rows={1}
                placeholder={
                  staticSite
                    ? '静态证据站不提供交互；请用本地一键启动或面试窗口的隧道地址'
                    : '用中文提问，Enter 发送，Shift+Enter 换行'
                }
                disabled={busy || staticSite}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    event.currentTarget.form?.requestSubmit()
                  }
                }}
              />
              <div className="composer-row">
                <label className="identity">
                  模拟用户 ID（可选）
                  <input
                    value={customerId}
                    placeholder="customer_unique_id"
                    disabled={busy}
                    onChange={(event) => setCustomerId(event.target.value)}
                  />
                </label>
                <span className="hint">仅用于演示「我的数据」类问题</span>
                <button
                  className="send"
                  type="submit"
                  disabled={busy || staticSite || !draft.trim()}
                >
                  发送
                </button>
              </div>
            </div>
          </form>
        </>
      )}
    </div>
  )
}
