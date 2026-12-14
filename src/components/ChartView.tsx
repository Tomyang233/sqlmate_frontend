import { useEffect, useRef } from 'react'
import * as echarts from 'echarts'
import type { EChartsOption } from 'echarts'
import type { ChartPayload } from '../types'

export function ChartView({ chart }: { chart: ChartPayload }) {
  const holder = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = holder.current
    if (!element || chart.type === 'table' || !chart.option) return
    const instance = echarts.init(element)
    instance.setOption(chart.option as EChartsOption, true)
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(element)
    return () => {
      observer.disconnect()
      instance.dispose()
    }
  }, [chart])

  if (chart.type === 'table' || !chart.option) {
    return <div className="chart-note">图型：表格（规则未给出更合适的图）</div>
  }

  return (
    <>
      <div className="chart" ref={holder} />
      <div className="chart-note">
        图型：{chart.type} · 来源：{chart.source === 'llm' ? '模型兜底' : '规则'}
      </div>
    </>
  )
}
