import { useEffect, useState } from 'react'
import { fetchEvidence, fetchEvidenceSource } from '../api'
import type {
  EvidenceComparison,
  EvidenceDemo,
  EvidencePayload,
  RepairDetail,
  RunOption,
} from '../types'

const KIND_LABEL: Record<EvidenceDemo['kind'], string> = {
  clear: '普通清晰样本',
  ambiguous: '歧义追问样本',
  repair: '触发修复样本',
}

const KIND_HINT: Record<EvidenceDemo['kind'], string> = {
  clear: '未触发追问与修复，用来对照默认行为',
  ambiguous: '命中 v1 槽位并由脚本化用户作答',
  repair: '首轮执行失败后触发有界修复',
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function pct(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${(value * 100).toFixed(2)}%`
}

function text(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

function pickBaseline(runs: RunOption[], selectedId: string): string {
  const selected = runs.find((run) => run.run_id === selectedId)
  const others = runs.filter((run) => run.run_id !== selectedId)
  if (!selected) return others[0]?.run_id ?? ''
  const comparable = others.filter(
    (run) =>
      run.dataset_sha256 === selected.dataset_sha256 &&
      run.model === selected.model &&
      run.seed === selected.seed &&
      run.temperature === selected.temperature,
  )
  return (comparable.find((run) => run.stage === 'm2') ?? comparable[0])?.run_id ?? ''
}

export function EvidencePage() {
  const [runs, setRuns] = useState<RunOption[]>([])
  const [runId, setRunId] = useState('')
  const [baselineId, setBaselineId] = useState('')
  const [data, setData] = useState<EvidencePayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [staticMode, setStaticMode] = useState(false)
  const [snapshotAt, setSnapshotAt] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchEvidenceSource()
      .then((source) => {
        if (cancelled) return
        setRuns(source.runs)
        setStaticMode(source.static)
        setSnapshotAt(source.generatedAt)
        if (source.runs.length === 0) {
          setError('artifacts/runs/ 下没有可展示的 dev 完整 run')
          setLoading(false)
          return
        }
        const first = source.runs[0].run_id
        setRunId(first)
        setBaselineId(
          source.static
            ? source.runs[0].baseline_run_id ?? ''
            : pickBaseline(source.runs, first),
        )
      })
      .catch((reason) => {
        if (cancelled) return
        setError(errorMessage(reason))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const selectRun = (next: string) => {
    setRunId(next)
    const run = runs.find((item) => item.run_id === next)
    setBaselineId(staticMode ? run?.baseline_run_id ?? '' : pickBaseline(runs, next))
  }

  const baselineOptions = staticMode
    ? runs.filter((run) => run.run_id === baselineId)
    : runs.filter((run) => run.run_id !== runId)
  const orphanBaseline =
    staticMode && baselineId !== '' && !runs.some((run) => run.run_id === baselineId)

  useEffect(() => {
    if (!runId) return
    let cancelled = false
    setLoading(true)
    fetchEvidence(runId, baselineId || null)
      .then((payload) => {
        if (cancelled) return
        setData(payload)
        setError(null)
      })
      .catch((reason) => {
        if (cancelled) return
        setData(null)
        setError(errorMessage(reason))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [runId, baselineId])

  return (
    <main className="main evidence-main">
      <section className="boundary-sticky">
        <div className="boundary-head">
          <span className="boundary-tag">边界</span>
          <p className="boundary-line">{data?.boundary.summary ?? FALLBACK_SUMMARY}</p>
        </div>
        {data && (
          <div className="meta-chips">
            {data.boundary.meta.map((item) => (
              <span
                className="meta-chip"
                key={item.label}
                title={`${item.label}: ${text(item.value)}`}
              >
                <b>{item.label}</b>
                <span className="meta-value">{text(item.value)}</span>
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="evidence-controls">
        <label>
          当前 run
          <select
            value={runId}
            title={runId}
            onChange={(event) => selectRun(event.target.value)}
          >
            {runs.map((run) => (
              <option value={run.run_id} key={run.run_id}>
                {run.run_id} · {run.stage} · EX {run.ex}/{run.total}
              </option>
            ))}
          </select>
        </label>
        <label>
          对比基线
          <select
            value={baselineId}
            title={baselineId}
            onChange={(event) => setBaselineId(event.target.value)}
          >
            <option value="">（不对比）</option>
            {orphanBaseline && (
              <option value={baselineId}>{baselineId} · 快照基线</option>
            )}
            {baselineOptions.map((run) => (
              <option value={run.run_id} key={run.run_id}>
                {run.run_id} · {run.stage} · EX {run.ex}/{run.total}
              </option>
            ))}
          </select>
        </label>
        {data?.run && (
          <div className="controls-meta">
            模型 {text(data.run.model)} · seed {text(data.run.seed)} · 温度{' '}
            {text(data.run.temperature)} · {text(data.run.split)} /{' '}
            {text(data.run.sample_count)} 条
          </div>
        )}
        {staticMode && (
          <div className="controls-meta">
            静态快照 · 导出 {text(snapshotAt)} · 数据不会自动更新，新 run 需重新导出
          </div>
        )}
      </section>

      {loading && <div className="table-note">正在读取落盘产物…</div>}
      {error && <div className="error-line">证据加载失败：{error}</div>}

      {data && (
        <>
          <section className="cards">
            {data.cards.map((card) => (
              <article className="metric-card" key={card.key}>
                <div className="metric-label">{card.label}</div>
                <div className="metric-value">
                  {card.value}
                  {card.rate && <span className="metric-rate">{card.rate}</span>}
                </div>
                <div className="metric-note">{card.note}</div>
                <div className="metric-source">
                  run {card.run_id} · N={card.denominator}
                </div>
              </article>
            ))}
          </section>

          <section className="false-clarify">
            <div className="section-title">误追问口径</div>
            <p>
              Clear {data.false_clarify.count} / {data.false_clarify.clear_total}（
              {pct(data.false_clarify.rate)}）· {data.false_clarify.sample_rule} ·{' '}
              {data.false_clarify.detection_space}
            </p>
            <p className="table-note">{data.false_clarify.criterion}</p>
            {data.false_clarify.count === 0 && (
              <p className="table-note">
                0/N 只说明该检测空间内未发生；按 rule of three 上界 ≈{' '}
                {pct(data.false_clarify.upper_bound)}。
              </p>
            )}
          </section>

          <section className="attribution-block">
            <div className="section-title">归因口径</div>
            <ul className="attribution-lines">
              {data.attribution.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div className="attribution-counts">
              {data.attribution.counts.map((item) => (
                <span className="tag" key={item.label}>
                  {item.label} {item.count}
                </span>
              ))}
            </div>
          </section>

          <section className="demos">
            <div className="section-title">演示样本（dev，最多 3 条）</div>
            {data.demos.map((demo) => (
              <DemoCard demo={demo} key={demo.id} />
            ))}
          </section>

          {data.comparison && (
            <ComparisonSection comparison={data.comparison} method={data.method.comparison} />
          )}

          <section className="method">
            <div className="section-title">边界声明全文</div>
            <ul className="boundary-full">
              {data.boundary.statements.map((statement) => (
                <li key={statement}>{statement}</li>
              ))}
            </ul>
            <div className="section-title method-title">方法与口径脚注</div>
            <p>{data.method.false_clarify}</p>
            <p>{data.method.comparison}</p>
            <p>{data.method.context}</p>
          </section>
        </>
      )}
    </main>
  )
}

const FALLBACK_SUMMARY = '仅展示 dev 落盘产物；不调模型、不重跑沙箱。'

function DemoCard({ demo }: { demo: EvidenceDemo }) {
  const { groups } = demo
  return (
    <article className="demo-card">
      <div className="demo-head">
        <span className={`demo-tag ${demo.kind}`}>{KIND_LABEL[demo.kind]}</span>
        <span className="demo-id">{demo.id}</span>
        <span className="demo-hint">{KIND_HINT[demo.kind]}</span>
      </div>

      <div className="blocks">
        <section className="block">
          <div className="block-title">① 我理解的问题</div>
          <p className="block-question">{demo.question}</p>
          <div className="tag-row">
            {demo.understood.semantics.map((item) => (
              <span className="tag" key={`${item.dimension}-${item.assumption}`}>
                <b>{text(item.dimension)}</b>
                {text(item.assumption)}
              </span>
            ))}
          </div>
          <div className="block-note">
            涉及表：{demo.understood.tables.join(' · ') || '—'} · 算子：
            {demo.understood.operators.join(' · ') || '—'}
          </div>
        </section>

        {demo.confirm && (
          <section className="block confirm">
            <div className="block-title">② 需要你确认</div>
            <p className="block-question">{demo.confirm.question?.question ?? '未记录追问文本'}</p>
            <div className="options-list">
              {demo.confirm.question?.options.map((option) => (
                <div className="option-row" key={option.id}>
                  <span className="option-id">{option.id}</span>
                  <span className="option-label">{option.label}</span>
                  {option.default && <span className="badge">协议默认</span>}
                  <span className="option-note">{option.interpretation}</span>
                </div>
              ))}
            </div>
            <div className="block-note">
              追问槽位 {text(demo.confirm.asked_slot)} · 标注槽位{' '}
              {text(demo.confirm.gold_slot)} · oracle {text(demo.confirm.oracle_outcome)}
            </div>
            <div className="selection">
              已选：{demo.confirm.selection}
              <span className="table-note">（{demo.confirm.selection_note}）</span>
            </div>
          </section>
        )}

        <section className="block">
          <div className="block-title">③ 答案</div>
          <div className="answer-meta">
            <span className={demo.answer.ex ? 'ex ok' : 'ex fail'}>
              EX {demo.answer.ex ? '通过' : '未通过'}
            </span>
            <span>{demo.answer.row_count ?? '—'} 行</span>
            <span>{demo.answer.truncated ? '已截断' : '未截断'}</span>
            <span>
              {demo.answer.latency_s === null ? '耗时 —' : `耗时 ${demo.answer.latency_s}s`}
            </span>
            {demo.answer.error_code && <span className="error-line">{demo.answer.error_code}</span>}
          </div>
          <details className="sqlbox">
            <summary>查看 SQL</summary>
            <pre>{demo.answer.sql || '—'}</pre>
          </details>
          <div className="block-note">{demo.answer.note}</div>
        </section>
      </div>

      <div className="groups">
        <details className="group">
          <summary>A 为什么追问</summary>
          <div className="group-body">
            <div className="kv-line">{groups.why_clarify.hit_note}</div>
            <div className="kv-line">
              检测 {text(groups.why_clarify.detection_version)} · 判定{' '}
              {text(groups.why_clarify.reason)} · 追问槽位{' '}
              {text(groups.why_clarify.asked_slot)} · 终止{' '}
              {text(groups.why_clarify.terminated_reason)} · 最多{' '}
              {text(groups.why_clarify.max_turns)} 轮
            </div>
            {groups.why_clarify.candidates.length > 0 && (
              <ul className="group-list">
                {groups.why_clarify.candidates.map((candidate) => (
                  <li key={`${candidate.option_id}-${candidate.sql}`}>
                    <span className="trace-table">{text(candidate.option_id)}</span>
                    <span>
                      执行 {candidate.execution_ok ? '成功' : '失败'}
                      {candidate.error_code ? `（${candidate.error_code}）` : ''} ·{' '}
                      {candidate.row_count ?? '—'} 行
                    </span>
                    <details className="sqlbox">
                      <summary>候选 SQL</summary>
                      <pre>{candidate.sql || '—'}</pre>
                    </details>
                  </li>
                ))}
              </ul>
            )}
            {groups.why_clarify.divergent_pairs.map((pair) => (
              <div className="kv-line" key={`${pair.left}-${pair.right}`}>
                分歧：{pair.left} vs {pair.right} · {pair.reason}
              </div>
            ))}
          </div>
        </details>

        <details className="group">
          <summary>B SQL 怎么来的</summary>
          <div className="group-body">
            <div className="kv-line">
              口径版本 {text(groups.sql_origin.business_semantics_version)} · hash{' '}
              {text(groups.sql_origin.business_semantics_hash)} · prompt{' '}
              {text(groups.sql_origin.system_prompt_hash)} · schema{' '}
              {text(groups.sql_origin.schema_hash)}
            </div>
            <div className="kv-line">
              模型 {text(groups.sql_origin.model)} · seed {text(groups.sql_origin.seed)} · 温度{' '}
              {text(groups.sql_origin.temperature)}
            </div>
            <div className="kv-line">表 / 列（来自实际执行 SQL 的解析）</div>
            {groups.sql_origin.trace.tables.length === 0 ? (
              <div className="table-note">未解析出表或列。</div>
            ) : (
              <ul className="group-list">
                {groups.sql_origin.trace.tables.map((table) => (
                  <li key={table.name}>
                    <span className="trace-table" title={table.description}>
                      {table.name}
                    </span>
                    <span className="trace-columns">
                      {table.columns.length > 0 ? table.columns.join(' · ') : '未列出具体列'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!groups.sql_origin.trace.parse_ok && (
              <div className="trace-warn">SQL 解析失败，无法核对表列。</div>
            )}
            {groups.sql_origin.trace.unknown.length > 0 && (
              <div className="trace-warn">
                不在 schema 中的引用：{groups.sql_origin.trace.unknown.join('、')}
              </div>
            )}
            {groups.sql_origin.semantics.length > 0 && (
              <ul className="attribution-lines">
                {groups.sql_origin.semantics.map((item) => (
                  <li key={`${item.dimension}-${item.assumption}`}>
                    {text(item.dimension)}：{text(item.assumption)}
                  </li>
                ))}
              </ul>
            )}
            <div className="table-note">{groups.sql_origin.note}</div>
          </div>
        </details>

        <details className="group">
          <summary>C 执行与修复</summary>
          <div className="group-body">
            <div className="kv-line">
              轮次 {groups.execution_repair.attempt_count} · 行数{' '}
              {text(groups.execution_repair.row_count)} ·{' '}
              {groups.execution_repair.truncated ? '已截断' : '未截断'} · 错误码{' '}
              {text(groups.execution_repair.error_code)} · 耗时{' '}
              {text(groups.execution_repair.latency_s)}s
            </div>
            {groups.execution_repair.repair ? (
              <RepairBlock repair={groups.execution_repair.repair} />
            ) : (
              <div className="table-note">本样本未触发自修复。</div>
            )}
          </div>
        </details>

        <details className="group">
          <summary>D 判定依据</summary>
          <div className="group-body">
            <div className="kv-line">
              EX {groups.verdict.ex ? '通过' : '未通过'} · 失败类型{' '}
              {text(groups.verdict.failure_type)} · 归因{' '}
              {text(groups.verdict.attribution.label)}（
              {text(groups.verdict.attribution.source)}）·{' '}
              {text(groups.verdict.attribution.detail)}
            </div>
            <div className="kv-line">
              gold {text(groups.verdict.gold_row_count)} 行 / hash{' '}
              {text(groups.verdict.gold_result_hash)} · 预测{' '}
              {text(groups.verdict.final_row_count)} 行 / hash{' '}
              {text(groups.verdict.final_result_hash)} · 哈希一致{' '}
              {groups.verdict.hash_match ? '是' : '否'}
            </div>
            <div className="sql-pair">
              <details className="sqlbox">
                <summary>查看 gold SQL</summary>
                <pre>{groups.verdict.gold_sql || '—'}</pre>
              </details>
              <details className="sqlbox">
                <summary>查看最终 SQL</summary>
                <pre>{groups.verdict.final_sql || '—'}</pre>
              </details>
            </div>
            <div className="table-note">{groups.verdict.note}</div>
          </div>
        </details>
      </div>
    </article>
  )
}

function RepairBlock({ repair }: { repair: RepairDetail }) {
  return (
    <div className="repair-block">
      <div className="kv-line">
        触发修复 · 轮次 {text(repair.repair_count)} / 上限 {text(repair.max_repairs)} · 停止原因{' '}
        {text(repair.stop_reason)} · 恢复 {repair.recovered ? '是' : '否'} · 回退首轮{' '}
        {repair.reverted ? '是' : '否'} · EX 修复 {repair.ex_repaired ? '是' : '否'}
      </div>
      <div className="kv-line">首轮错误码 {text(repair.initial_error_code)}</div>
      {repair.first_error_message && (
        <pre className="error-pre">{repair.first_error_message}</pre>
      )}
      <details className="sqlbox">
        <summary>查看首轮 SQL</summary>
        <pre>{repair.first_sql || '—'}</pre>
      </details>
      <details className="sqlbox">
        <summary>查看修复后 SQL</summary>
        <pre>{repair.repaired_sql || '—'}</pre>
      </details>
    </div>
  )
}

function ComparisonSection({
  comparison,
  method,
}: {
  comparison: EvidenceComparison
  method: string
}) {
  return (
    <section className="comparison">
      <div className="section-title">实验对比（dev 逐题配对）</div>
      {!comparison.available ? (
        <div className="error-line">
          不可配对：{comparison.issues.join('；') || '配置不一致'}
        </div>
      ) : (
        <>
          <div className="kv-line">
            基线 {comparison.baseline_run_id}（{text(comparison.baseline_stage)}）→ 当前{' '}
            {comparison.run_id}（{text(comparison.stage)}）
          </div>
          <div className="comparison-grid">
            <div>
              <b>两次都通过</b>
              <span>{comparison.counts.both_pass ?? 0}</span>
            </div>
            <div>
              <b>失败 → 正确</b>
              <span>{comparison.counts.fixed ?? 0}</span>
            </div>
            <div>
              <b>正确 → 失败</b>
              <span>{comparison.counts.regressed ?? 0}</span>
            </div>
            <div>
              <b>两次都失败</b>
              <span>{comparison.counts.both_fail ?? 0}</span>
            </div>
            <div>
              <b>净变化</b>
              <span>{comparison.counts.net !== undefined ? `${comparison.counts.net > 0 ? '+' : ''}${comparison.counts.net}` : '—'}</span>
            </div>
          </div>
          {comparison.insufficient_sample ? (
            <div className="table-note">
              insufficient_sample：可用配对 {comparison.usable} 题，不给百分比与区间。
            </div>
          ) : (
            <div className="kv-line">
              基线 EX {pct(comparison.rates?.baseline)} · 当前 EX{' '}
              {pct(comparison.rates?.candidate)} · 变化{' '}
              {comparison.rates
                ? `${comparison.rates.delta >= 0 ? '+' : ''}${(comparison.rates.delta * 100).toFixed(2)}pp`
                : '—'}{' '}
              · 95% CI [{((comparison.ci?.low ?? 0) * 100).toFixed(2)},{' '}
              {((comparison.ci?.high ?? 0) * 100).toFixed(2)}]pp（
              {comparison.ci?.resamples ?? 0} 次重采样，seed {comparison.ci?.seed ?? '—'}）
            </div>
          )}
          {comparison.llm_error_ids.length > 0 && (
            <div className="table-note">
              llm_error 单列、不计对错：{comparison.llm_error_ids.join('、')}
            </div>
          )}
          <FlipList title="失败 → 正确" items={comparison.fixed} />
          <FlipList title="正确 → 失败" items={comparison.regressed} />
          <p className="method-note">{method}</p>
        </>
      )}
    </section>
  )
}

function FlipList({
  title,
  items,
}: {
  title: string
  items: EvidenceComparison['fixed']
}) {
  return (
    <div className="flip-list">
      <div className="kv-line">{title}</div>
      {items.length === 0 ? (
        <div className="table-note">无。</div>
      ) : (
        <ul className="group-list">
          {items.map((item) => (
            <li key={item.id}>
              <span className="trace-table">{item.id}</span>
              <span>{item.question}</span>
              <span className="tag">{item.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
