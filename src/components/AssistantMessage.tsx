import type { AssistantData, ClarificationOption, ClarificationPayload, Phase } from '../types'
import { ChartView } from './ChartView'
import { ClarifyCard } from './ClarifyCard'
import { Explanation } from './Explanation'
import { ResultTable } from './ResultTable'

const PHASE_LABEL: Record<Phase, string> = {
  INIT: '准备中',
  DETECTING: '正在判断是否需要澄清',
  GENERATING: '正在生成 SQL',
  EXECUTING: '正在沙箱执行',
  CLARIFYING: '等待确认统计口径',
  FIXING: '正在修复 SQL',
  FINISHED: '已完成',
}

interface Props {
  data: AssistantData
  disabled: boolean
  onAnswer: (clarify: ClarificationPayload, option: ClarificationOption) => void
}

export function AssistantMessage({ data, disabled, onAnswer }: Props) {
  const statusText = resolveStatus(data)
  const statusClass =
    data.status === 'error' ? 'status error' : data.status === 'done' ? 'status ok' : 'status'

  return (
    <div className="assistant-card">
      <div className={statusClass}>{statusText}</div>
      {data.error && <div className="error-line">请求失败：{data.error}</div>}
      {data.explain && <Explanation data={data.explain} />}
      {data.result && data.result.final_sql && (
        <details className="sqlbox">
          <summary>查看 SQL</summary>
          <pre>{data.result.final_sql}</pre>
        </details>
      )}
      {data.table && <ResultTable data={data.table} />}
      {data.chart && <ChartView chart={data.chart} />}
      {data.clarify && (
        <ClarifyCard
          clarify={data.clarify}
          answeredOption={data.answeredOption}
          disabled={disabled}
          onAnswer={onAnswer}
        />
      )}
    </div>
  )
}

function resolveStatus(data: AssistantData): string {
  if (data.status === 'error') return '请求失败'
  if (data.status === 'running') {
    return data.phase ? `${PHASE_LABEL[data.phase]}…` : '准备中'
  }
  if (data.needsClarification) return '已给出基线结果；确认口径后会重新生成。'
  if (data.terminatedReason === 'degraded') return '已完成；澄清未生效，展示首轮结果。'
  return '已完成。'
}
