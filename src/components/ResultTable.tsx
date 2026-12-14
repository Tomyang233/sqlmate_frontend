import type { ResultPayload } from '../types'

const PREVIEW_LIMIT = 50

export function ResultTable({ data }: { data: ResultPayload }) {
  if (data.error_code) {
    const detail = data.error_message ? ` · ${data.error_message}` : ''
    return <div className="error-line">执行失败：{data.error_code}{detail}</div>
  }
  if (data.columns.length === 0) {
    return <div className="table-note">没有返回列</div>
  }

  const rows = data.rows.slice(0, PREVIEW_LIMIT)
  const notes = [
    rows.length < data.row_count
      ? `仅展示前 ${PREVIEW_LIMIT} 行（共 ${data.row_count} 行）`
      : `${data.row_count} 行`,
    `耗时 ${data.elapsed_ms} ms`,
  ]
  if (data.truncated) notes.push('结果超过沙箱上限，已截断')

  return (
    <div className="table-wrap">
      <table className="result">
        <thead>
          <tr>
            {data.columns.map((column, index) => (
              <th key={`${column}-${index}`}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="table-note" colSpan={data.columns.length}>
                查询成功，但没有数据
              </td>
            </tr>
          ) : (
            rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((value, cellIndex) => (
                  <Cell key={cellIndex} value={value} />
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      <div className="table-note">{notes.join(' · ')}</div>
    </div>
  )
}

function Cell({ value }: { value: string | number | null }) {
  if (value === null) return <td className="null">NULL</td>
  if (typeof value === 'number') return <td className="num">{formatNumber(value)}</td>
  return <td>{value}</td>
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  if (Number.isInteger(value)) return String(value)
  return String(Math.round(value * 100) / 100)
}
