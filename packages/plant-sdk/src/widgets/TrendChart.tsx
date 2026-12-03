import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatClock, formatCompact, formatValue, niceTicks, type Limits } from '../format'
import { useTagHistory, useTagList, type TrendPoint } from '../hooks'

export interface TrendSeries {
  tag: string
  /** Legend name. Defaults to the tag's description, then its name. */
  label?: string
}

export interface TrendChartProps {
  /**
   * Tags to plot, all in the SAME unit — the chart has one y-axis by design.
   * Up to 8; colors are assigned by position and stay with the tag.
   */
  tags: (string | TrendSeries)[]
  /** Seconds of history shown. Default 600. */
  windowSec?: number
  /** Plot height in px, including the time axis. Default 220. */
  height?: number
  /** Unit shown in the tooltip and table. Defaults to the first tag's unit. */
  unit?: string
  decimals?: number
  /** Fix the y-axis instead of fitting it to the data. */
  min?: number
  max?: number
  /** Draws threshold lines at the given limits. */
  limits?: Limits
  /** Accessible name for the chart. */
  label?: string
}

const MAX_SERIES = 8
const M = { top: 10, right: 18, bottom: 24, left: 46 }

function useHistories(tags: string[], windowSec: number): TrendPoint[][] {
  // Fixed-length hook list: unused slots subscribe to nothing.
  const out: TrendPoint[][] = []
  for (let i = 0; i < MAX_SERIES; i++) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    out.push(useSlot(tags[i], windowSec))
  }
  return out.slice(0, tags.length)
}

function useSlot(tag: string | undefined, windowSec: number): TrendPoint[] {
  return useTagHistory(tag ?? '', { windowSec: tag ? windowSec : 1, maxPoints: tag ? 240 : 1 })
}

function nearest(points: TrendPoint[], t: number): TrendPoint | undefined {
  if (!points.length) return undefined
  let lo = 0
  let hi = points.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (points[mid]!.t < t) lo = mid
    else hi = mid
  }
  const a = points[lo]!
  const b = points[hi]!
  return Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b
}

/** Live multi-series line chart with a legend, crosshair tooltip, keyboard stepping and a table view. */
export function TrendChart({ tags, windowSec = 600, height = 220, unit, decimals, min, max, limits, label }: TrendChartProps) {
  const series = useMemo(
    () => tags.slice(0, MAX_SERIES).map((t) => (typeof t === 'string' ? { tag: t } : t)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tags.map((t) => (typeof t === 'string' ? t : `${t.tag}|${t.label ?? ''}`)).join(',')],
  )
  const metaList = useTagList()
  const histories = useHistories(series.map((s) => s.tag), windowSec)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hoverT, setHoverT] = useState<number | null>(null)
  const [showTable, setShowTable] = useState(false)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => setWidth(entries[0]?.contentRect.width ?? 0))
    ro.observe(el)
    return () => ro.disconnect()
  }, [showTable])

  const names = series.map((s) => s.label ?? metaList.find((m) => m.name === s.tag)?.description ?? s.tag)
  const resolvedUnit = unit ?? metaList.find((m) => m.name === series[0]?.tag)?.unit

  let tMax = -Infinity
  let dMin = Infinity
  let dMax = -Infinity
  for (const pts of histories) {
    for (const p of pts) {
      if (p.t > tMax) tMax = p.t
      if (p.v < dMin) dMin = p.v
      if (p.v > dMax) dMax = p.v
    }
  }
  const hasData = Number.isFinite(tMax)
  if (!hasData) {
    tMax = Date.now()
    dMin = 0
    dMax = 1
  }
  for (const v of [limits?.lowLow, limits?.low, limits?.high, limits?.highHigh]) {
    if (v === undefined) continue
    if (v < dMin) dMin = v
    if (v > dMax) dMax = v
  }
  const pad = (dMax - dMin) * 0.08 || Math.abs(dMax) * 0.05 || 1
  const ticks = niceTicks(min ?? dMin - pad, max ?? dMax + pad, 4)
  const yMin = min ?? ticks[0] ?? 0
  const yMax = max ?? ticks[ticks.length - 1] ?? 1
  const tMin = tMax - windowSec * 1000

  const plotW = Math.max(0, width - M.left - M.right)
  const plotH = height - M.top - M.bottom
  const x = (t: number) => M.left + ((t - tMin) / (tMax - tMin)) * plotW
  const y = (v: number) => M.top + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH
  const compact = Math.max(Math.abs(yMin), Math.abs(yMax)) >= 10_000

  const withSeconds = windowSec <= 300
  const xTicks = useMemo(() => {
    const count = Math.max(2, Math.min(6, Math.floor(plotW / 110)))
    return Array.from({ length: count + 1 }, (_, i) => tMin + ((tMax - tMin) * i) / count)
  }, [plotW, tMin, tMax])

  const paths = histories.map((pts) => {
    let d = ''
    for (const p of pts) {
      if (p.t < tMin) continue
      d += `${d ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(Math.min(yMax, Math.max(yMin, p.v))).toFixed(1)}`
    }
    return d
  })

  const hover = hoverT === null ? null : Math.min(tMax, Math.max(tMin, hoverT))
  const hoverRows = hover === null ? [] : histories.map((pts) => nearest(pts, hover))
  const hoverX = hover === null ? 0 : x(hover)

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    if (px < M.left - 4 || px > M.left + plotW + 4 || plotW <= 0) return setHoverT(null)
    setHoverT(tMin + ((px - M.left) / plotW) * (tMax - tMin))
  }
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'Escape') return setHoverT(null)
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const step = (tMax - tMin) / 60
    const current = hover ?? tMax
    setHoverT(Math.min(tMax, Math.max(tMin, current + (e.key === 'ArrowLeft' ? -step : step))))
  }

  const single = series.length === 1
  const tableRows = useMemo(() => {
    if (!showTable) return []
    const base = histories[0] ?? []
    const stride = Math.max(1, Math.ceil(base.length / 40))
    const rows: { t: number; values: (number | undefined)[] }[] = []
    for (let i = base.length - 1; i >= 0; i -= stride) {
      const t = base[i]!.t
      rows.push({ t, values: histories.map((pts) => nearest(pts, t)?.v) })
    }
    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTable, histories.map((h) => h.length + ':' + (h[h.length - 1]?.t ?? 0)).join(',')])

  return (
    <div className="bp-trend">
      <div className="bp-trend-top">
        {!single && (
          <div className="bp-legend">
            {series.map((s, i) => {
              const last = histories[i]?.[histories[i]!.length - 1]
              return (
                <span key={s.tag} className="bp-legend-item">
                  <span className="bp-legend-key" style={{ background: `var(--bp-series-${i + 1})` }} />
                  {names[i]}
                  <span className="bp-legend-value">{formatValue(last?.v ?? null, decimals)}</span>
                </span>
              )
            })}
          </div>
        )}
        <button type="button" className="bp-trend-toggle" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable}>
          {showTable ? 'Chart' : 'Table'}
        </button>
      </div>

      {showTable ? (
        <div className="bp-table-wrap" style={{ maxHeight: height }}>
          <table className="bp-table">
            <thead>
              <tr>
                <th>Time</th>
                {names.map((n, i) => (
                  <th key={series[i]!.tag}>
                    {n}
                    {resolvedUnit ? ` (${resolvedUnit})` : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row) => (
                <tr key={row.t}>
                  <td>{formatClock(row.t, true)}</td>
                  {row.values.map((v, i) => (
                    <td key={series[i]!.tag}>{formatValue(v ?? null, decimals)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bp-trend-plot" ref={wrapRef}>
          <svg
            height={height}
            role="img"
            aria-label={label ?? `Trend of ${names.join(', ')}`}
            tabIndex={0}
            onPointerMove={onMove}
            onPointerLeave={() => setHoverT(null)}
            onKeyDown={onKey}
            onBlur={() => setHoverT(null)}
          >
            {width > 0 && (
              <>
                {ticks.map((v) => (
                  <g key={v}>
                    <line x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)} stroke="var(--bp-grid)" strokeWidth="1" />
                    <text x={M.left - 8} y={y(v) + 4} textAnchor="end" className="bp-axis-text">
                      {formatCompact(v, compact)}
                    </text>
                  </g>
                ))}
                <line x1={M.left} x2={M.left + plotW} y1={M.top + plotH} y2={M.top + plotH} stroke="var(--bp-axis)" strokeWidth="1" />
                {xTicks.map((t, i) => (
                  <text
                    key={i}
                    x={x(t)}
                    y={height - 6}
                    textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
                    className="bp-axis-text"
                  >
                    {formatClock(t, withSeconds)}
                  </text>
                ))}
                {(['lowLow', 'low', 'high', 'highHigh'] as const).map((k) => {
                  const v = limits?.[k]
                  if (v === undefined || v < yMin || v > yMax) return null
                  const critical = k === 'lowLow' || k === 'highHigh'
                  return (
                    <g key={k}>
                      <line
                        x1={M.left}
                        x2={M.left + plotW}
                        y1={y(v)}
                        y2={y(v)}
                        stroke={critical ? 'var(--bp-critical)' : 'var(--bp-warning)'}
                        strokeWidth="1"
                        strokeDasharray="5 4"
                      />
                      <text x={M.left + plotW} y={y(v) - 4} textAnchor="end" className="bp-axis-text">
                        {k === 'highHigh' ? 'High-high' : k === 'high' ? 'High' : k === 'low' ? 'Low' : 'Low-low'} {formatValue(v, decimals)}
                      </text>
                    </g>
                  )
                })}
                {single && paths[0] && histories[0]!.length > 1 && (
                  <path
                    d={`${paths[0]}L${x(histories[0]![histories[0]!.length - 1]!.t).toFixed(1)} ${M.top + plotH}L${x(Math.max(tMin, histories[0]![0]!.t)).toFixed(1)} ${M.top + plotH}Z`}
                    fill="var(--bp-series-1)"
                    opacity="0.1"
                  />
                )}
                {paths.map((d, i) =>
                  d ? (
                    <path key={series[i]!.tag} d={d} fill="none" stroke={`var(--bp-series-${i + 1})`} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  ) : null,
                )}
                {hover === null &&
                  histories.map((pts, i) => {
                    const last = pts[pts.length - 1]
                    if (!last || last.t < tMin) return null
                    return (
                      <circle key={series[i]!.tag} cx={x(last.t)} cy={y(Math.min(yMax, Math.max(yMin, last.v)))} r="4" fill={`var(--bp-series-${i + 1})`} stroke="var(--bp-surface)" strokeWidth="2" />
                    )
                  })}
                {hover !== null && (
                  <>
                    <line x1={hoverX} x2={hoverX} y1={M.top} y2={M.top + plotH} stroke="var(--bp-axis)" strokeWidth="1" />
                    {hoverRows.map((p, i) =>
                      p && p.t >= tMin ? (
                        <circle key={series[i]!.tag} cx={x(p.t)} cy={y(Math.min(yMax, Math.max(yMin, p.v)))} r="4" fill={`var(--bp-series-${i + 1})`} stroke="var(--bp-surface)" strokeWidth="2" />
                      ) : null,
                    )}
                  </>
                )}
              </>
            )}
          </svg>
          {!hasData && <div className="bp-trend-empty">Waiting for data…</div>}
          {hover !== null && hasData && (
            <div className="bp-tooltip" style={hoverX > width / 2 ? { right: width - hoverX + 12 } : { left: hoverX + 12 }}>
              <div className="bp-tooltip-time">{formatClock(hover, true)}</div>
              {series.map((s, i) => (
                <div key={s.tag} className="bp-tooltip-row">
                  <span className="bp-legend-key" style={{ background: `var(--bp-series-${i + 1})` }} />
                  {names[i]}
                  <b>
                    {formatValue(hoverRows[i]?.v ?? null, decimals)}
                    {resolvedUnit ? ` ${resolvedUnit}` : ''}
                  </b>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
