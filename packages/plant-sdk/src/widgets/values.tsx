import type { CSSProperties } from 'react'
import { describeLimit, evaluateLimits, formatValue, type LimitState, type Limits } from '../format'
import { toNumber, useTag, useTagHistory } from '../hooks'
import { StateChip, type Status } from './basic'

const STATE_COLOR: Record<LimitState, string> = {
  normal: 'var(--bp-series-1)',
  warning: 'var(--bp-warning)',
  critical: 'var(--bp-critical)',
}

function limitStatus(state: LimitState): Status {
  return state === 'critical' ? 'critical' : 'warning'
}

function qualityChip(quality: string) {
  if (quality === 'stale') return <StateChip status="stale">Stale</StateChip>
  if (quality === 'bad') return <StateChip status="stale">Bad signal</StateChip>
  if (quality === 'unknown') return <StateChip status="stale">No data</StateChip>
  return null
}

export interface SparklineProps {
  tag: string
  /** Seconds of history to draw. Default 600. */
  windowSec?: number
}

/** Bare trend line for a tile. No axes — pair it with a value that names the number. */
export function Sparkline({ tag, windowSec = 600 }: SparklineProps) {
  const points = useTagHistory(tag, { windowSec, maxPoints: 48 })
  if (points.length < 2) return <svg className="bp-spark" aria-hidden />
  let min = Infinity
  let max = -Infinity
  for (const p of points) {
    if (p.v < min) min = p.v
    if (p.v > max) max = p.v
  }
  const span = max - min || 1
  const t0 = points[0]!.t
  const tSpan = points[points.length - 1]!.t - t0 || 1
  const d = points
    .map((p, i) => `${i ? 'L' : 'M'}${(((p.t - t0) / tSpan) * 100).toFixed(2)} ${(25 - ((p.v - min) / span) * 22).toFixed(2)}`)
    .join('')
  return (
    <svg className="bp-spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden>
      <path d={d} fill="none" stroke="var(--bp-text-2)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export interface ValueTileProps {
  tag: string
  /** Defaults to the tag's description, then its name. */
  label?: string
  /** Defaults to the tag's unit. */
  unit?: string
  decimals?: number
  /** Alarm limits. The tile stays neutral until one is crossed. */
  limits?: Limits
  /** Show a sparkline of recent history. Default true for numeric tags. */
  trend?: boolean
  /** 'lg' makes this the headline number of the view — use at most one. */
  size?: 'md' | 'lg'
}

/** A single live number with its label, unit, alarm state and recent trend. */
export function ValueTile({ tag, label, unit, decimals, limits, trend = true, size = 'md' }: ValueTileProps) {
  const { value, quality, meta } = useTag(tag)
  const num = toNumber(value)
  const state = quality === 'good' ? evaluateLimits(num, limits) : 'normal'
  const chip =
    qualityChip(quality) ??
    (state !== 'normal' ? <StateChip status={limitStatus(state)}>{describeLimit(num, limits)}</StateChip> : null)
  return (
    <div className="bp-tile" data-state={state} data-quality={quality} data-size={size}>
      <div className="bp-tile-head">
        <span className="bp-tile-label">{label ?? meta?.description ?? tag}</span>
        {chip}
      </div>
      <div className="bp-tile-value">
        <span className="bp-tile-num">{formatValue(value, decimals)}</span>
        {(unit ?? meta?.unit) && <span className="bp-tile-unit">{unit ?? meta?.unit}</span>}
      </div>
      {trend && typeof value !== 'string' && <Sparkline tag={tag} />}
    </div>
  )
}

interface RangeProps {
  tag: string
  label?: string
  unit?: string
  decimals?: number
  /** Scale bounds. Default to the tag's declared range, then 0–100. */
  min?: number
  max?: number
  limits?: Limits
}

function useRanged({ tag, label, unit, min, max, limits }: RangeProps) {
  const { value, quality, meta } = useTag(tag)
  const num = toNumber(value)
  const lo = min ?? meta?.min ?? 0
  const hi = max ?? meta?.max ?? 100
  const span = hi - lo || 1
  const fraction = num === null ? 0 : Math.min(1, Math.max(0, (num - lo) / span))
  const state = quality === 'good' ? evaluateLimits(num, limits) : 'normal'
  const position = (v: number) => Math.min(1, Math.max(0, (v - lo) / span))
  return {
    value,
    num,
    quality,
    lo,
    hi,
    fraction,
    state,
    position,
    label: label ?? meta?.description ?? tag,
    unit: unit ?? meta?.unit,
    color: quality === 'good' ? STATE_COLOR[state] : 'var(--bp-text-2)',
  }
}

function limitValues(limits?: Limits): number[] {
  if (!limits) return []
  return [limits.lowLow, limits.low, limits.high, limits.highHigh].filter((v): v is number => v !== undefined)
}

/** Horizontal bar for a value within a range. Good for rows of similar readings. */
export function Meter(props: RangeProps) {
  const r = useRanged(props)
  const style = {
    '--bp-meter-fill': r.color,
    '--bp-meter-track': `color-mix(in srgb, ${r.color} 18%, var(--bp-surface))`,
  } as CSSProperties
  return (
    <div className="bp-meter" style={style}>
      <div className="bp-meter-head">
        <span className="bp-meter-label">{r.label}</span>
        {/* State is never shown by color alone: name the crossed limit beside the bar. */}
        {r.state !== 'normal' && <StateChip status={limitStatus(r.state)}>{describeLimit(r.num, props.limits)}</StateChip>}
        <span className="bp-meter-value">
          {formatValue(r.value, props.decimals)}
          {r.unit && <small>{r.unit}</small>}
        </span>
      </div>
      <div
        className="bp-meter-track"
        role="meter"
        aria-label={r.label}
        aria-valuemin={r.lo}
        aria-valuemax={r.hi}
        aria-valuenow={r.num ?? undefined}
      >
        <div className="bp-meter-fill" style={{ width: `${r.fraction * 100}%` }} />
        {limitValues(props.limits).map((v) => (
          <span key={v} className="bp-meter-tick" style={{ left: `calc(${r.position(v) * 100}% - 1px)` }} />
        ))}
      </div>
    </div>
  )
}

const ARC_START = 150
const ARC_SWEEP = 240

function polar(cx: number, cy: number, radius: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180
  return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)]
}

function arc(cx: number, cy: number, radius: number, from: number, to: number): string {
  const [x0, y0] = polar(cx, cy, radius, from)
  const [x1, y1] = polar(cx, cy, radius, to)
  const large = to - from > 180 ? 1 : 0
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${radius} ${radius} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

/** Radial gauge for one reading against its range. Use for a few key values, not for rows of many. */
export function Gauge(props: RangeProps) {
  const r = useRanged(props)
  const cx = 100
  const cy = 96
  const radius = 78
  const end = ARC_START + ARC_SWEEP * r.fraction
  const [minX, minY] = polar(cx, cy, radius, ARC_START)
  const [maxX] = polar(cx, cy, radius, ARC_START + ARC_SWEEP)
  return (
    <div className="bp-gauge">
      <svg viewBox="0 0 200 160" role="meter" aria-label={r.label} aria-valuemin={r.lo} aria-valuemax={r.hi} aria-valuenow={r.num ?? undefined}>
        <path
          d={arc(cx, cy, radius, ARC_START, ARC_START + ARC_SWEEP)}
          fill="none"
          stroke={`color-mix(in srgb, ${r.color} 18%, var(--bp-surface))`}
          strokeWidth="10"
          strokeLinecap="round"
        />
        {r.fraction > 0.004 && (
          <path d={arc(cx, cy, radius, ARC_START, end)} fill="none" stroke={r.color} strokeWidth="10" strokeLinecap="round" />
        )}
        {limitValues(props.limits).map((v) => {
          const deg = ARC_START + ARC_SWEEP * r.position(v)
          const [x0, y0] = polar(cx, cy, radius - 9, deg)
          const [x1, y1] = polar(cx, cy, radius + 9, deg)
          return <line key={v} x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--bp-text-2)" strokeWidth="2" strokeLinecap="round" />
        })}
        <text x={cx} y={cy + 6} textAnchor="middle" className="bp-gauge-num">
          {formatValue(r.value, props.decimals)}
        </text>
        {r.unit && (
          <text x={cx} y={cy + 28} textAnchor="middle" className="bp-gauge-unit">
            {r.unit}
          </text>
        )}
        <text x={minX} y={minY + 20} textAnchor="middle" className="bp-gauge-range">
          {formatValue(r.lo, 0)}
        </text>
        <text x={maxX} y={minY + 20} textAnchor="middle" className="bp-gauge-range">
          {formatValue(r.hi, 0)}
        </text>
      </svg>
      <div className="bp-gauge-label">
        {r.state !== 'normal' ? (
          <StateChip status={limitStatus(r.state)}>
            {r.label} · {describeLimit(r.num, props.limits)}
          </StateChip>
        ) : (
          (qualityChip(r.quality) ?? r.label)
        )}
      </div>
    </div>
  )
}

/** Vessel with a fill level. For tank, silo and hopper levels. */
export function Tank(props: RangeProps) {
  const r = useRanged(props)
  const w = 64
  const h = 112
  const inner = h - 8
  const fillH = inner * r.fraction
  const top = 4 + inner - fillH
  return (
    <div className="bp-tank">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="meter" aria-label={r.label} aria-valuemin={r.lo} aria-valuemax={r.hi} aria-valuenow={r.num ?? undefined}>
        <defs>
          <clipPath id={`bp-tank-${props.tag.replace(/[^a-zA-Z0-9]/g, '-')}`}>
            <rect x="4" y="4" width={w - 8} height={inner} rx="8" />
          </clipPath>
        </defs>
        <rect x="4" y="4" width={w - 8} height={inner} rx="8" fill="var(--bp-track)" />
        <g clipPath={`url(#bp-tank-${props.tag.replace(/[^a-zA-Z0-9]/g, '-')})`}>
          <rect x="4" y={top} width={w - 8} height={fillH} fill={r.color} opacity="0.28" />
          {r.fraction > 0.01 && <rect x="4" y={top} width={w - 8} height="2" fill={r.color} />}
        </g>
        {limitValues(props.limits).map((v) => {
          const y = 4 + inner - inner * r.position(v)
          return <line key={v} x1="0" x2="8" y1={y} y2={y} stroke="var(--bp-text-2)" strokeWidth="2" strokeLinecap="round" />
        })}
      </svg>
      <div className="bp-tank-info">
        <span className="bp-tank-label">{r.label}</span>
        <span className="bp-tank-num">
          {formatValue(r.value, props.decimals)}
          {r.unit && <small>{r.unit}</small>}
        </span>
        {r.state !== 'normal' ? (
          <StateChip status={limitStatus(r.state)}>{describeLimit(r.num, props.limits)}</StateChip>
        ) : (
          qualityChip(r.quality)
        )}
      </div>
    </div>
  )
}
