import type { ExplainPayload } from '../types'

export function Explanation({ data }: { data: ExplainPayload }) {
  const { trace } = data
  return (
    <div className="explain">
      <div className="conclusion">
        <span className="conclusion-tag">结论</span>
        {data.summary}
      </div>
      <div className="trace">
        <div className="trace-title">所用表 / 列（来自实际执行的 SQL）</div>
        {trace.tables.length === 0 ? (
          <div className="table-note">未解析出表或列。</div>
        ) : (
          <ul className="trace-list">
            {trace.tables.map((table) => (
              <li key={table.name}>
                <span className="trace-table" title={table.description}>
                  {table.name}
                </span>
                {table.columns.length > 0 ? (
                  <span className="trace-columns">{table.columns.join(' · ')}</span>
                ) : (
                  <span className="trace-columns empty">未列出具体列</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {!trace.parse_ok && <div className="trace-warn">SQL 解析失败，无法核对表列。</div>}
        {trace.unknown.length > 0 && (
          <div className="trace-warn">
            以下引用不在已知 schema 中：{trace.unknown.join('、')}
          </div>
        )}
      </div>
    </div>
  )
}
