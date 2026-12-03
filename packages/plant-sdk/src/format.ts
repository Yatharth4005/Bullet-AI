import type { TagValue } from './protocol'

/**
 * Alarm limits in engineering units. `low`/`high` raise a warning;
 * `lowLow`/`highHigh` raise a critical alarm.
 */
export interface Limits {
  lowLow?: number
  low?: number
  high?: number
  highHigh?: number
}

export type LimitState = 'normal' | 'warning' | 'critical'

export function evaluateLimits(value: number | null, limits?: Limits): LimitState {
  if (value === null || !limits) return 'normal'
  if (limits.highHigh !== undefined && value >= limits.highHigh) return 'critical'
  if (limits.lowLow !== undefined && value <= limits.lowLow) return 'critical'
  if (limits.high !== undefined && value >= limits.high) return 'warning'
  if (limits.low !== undefined && value <= limits.low) return 'warning'
  return 'normal'
}

/** "High high", "Low" … — which limit a value has crossed, for alarm text. */
export function describeLimit(value: number | null, limits?: Limits): string | null {
  if (value === null || !limits) return null
  if (limits.highHigh !== undefined && value >= limits.highHigh) return 'High-high'
  if (limits.lowLow !== undefined && value <= limits.lowLow) return 'Low-low'
  if (limits.high !== undefined && value >= limits.high) return 'High'
  if (limits.low !== undefined && value <= limits.low) return 'Low'
  return null
}

/** Format a tag value for display. Numbers get grouping and fixed decimals; missing values read "—". */
export function formatValue(value: TagValue | undefined, decimals?: number): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  if (typeof value === 'string') return value
  if (!Number.isFinite(value)) return '—'
  const d = decimals ?? defaultDecimals(value)
  return value.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}

function defaultDecimals(value: number): number {
  const abs = Math.abs(value)
  if (abs >= 1000) return 0
  if (abs >= 100) return 1
  if (abs >= 1) return 1
  return 2
}

/** Compact axis label: 1,200 below ten thousand, then 12K / 3.4M. */
export function formatCompact(value: number, compact: boolean): string {
  if (!compact) return value.toLocaleString('en-US', { maximumFractionDigits: 2 })
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

export function formatClock(t: number, withSeconds: boolean): string {
  const d = new Date(t)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (!withSeconds) return `${hh}:${mm}`
  return `${hh}:${mm}:${String(d.getSeconds()).padStart(2, '0')}`
}

/** "12s", "4 min", "2 h 05 min" — elapsed time since `t`. */
export function formatAge(t: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`
}

/** Round tick positions covering [min, max] with about `count` steps. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return []
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1
    min -= pad
    max += pad
  }
  const raw = (max - min) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm >= 5 ? 10 : norm >= 2.5 ? 5 : norm >= 1.5 ? 2 : 1) * mag
  const start = Math.floor(min / step) * step
  const ticks: number[] = []
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(Number(v.toPrecision(12)))
  return ticks
}
