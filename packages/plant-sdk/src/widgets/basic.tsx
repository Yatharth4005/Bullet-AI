import type { ReactNode } from 'react'
import { useConnection, useTag } from '../hooks'
import type { TagValue } from '../protocol'

/** Reserved state vocabulary. Colors for these never double as series colors. */
export type Status = 'good' | 'warning' | 'serious' | 'critical' | 'neutral' | 'off' | 'stale'

export function StatusIcon({ status, size = 14 }: { status: Status; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true } as const
  switch (status) {
    case 'good':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path d="M4.6 8.3l2.2 2.2 4.6-4.8" fill="none" stroke="var(--bp-surface)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'warning':
    case 'serious':
      return (
        <svg {...common}>
          <path d="M8 1.2l7.2 13H.8z" fill="currentColor" />
          <path d="M8 6v4" stroke="#0b0b0b" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="8" cy="12.1" r="1" fill="#0b0b0b" />
        </svg>
      )
    case 'critical':
      return (
        <svg {...common}>
          <path d="M5 .8h6L15.2 5v6L11 15.2H5L.8 11V5z" fill="currentColor" />
          <path d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    case 'stale':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.6 2.2" />
        </svg>
      )
    case 'off':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      )
    default:
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="5" fill="currentColor" />
        </svg>
      )
  }
}

/** Icon + label state marker. The icon carries the status color; the label stays in text ink. */
export function StateChip({ status, children }: { status: Status; children: ReactNode }) {
  return (
    <span className="bp-chip">
      <span className={`bp-status-${status}`} style={{ display: 'inline-flex' }}>
        <StatusIcon status={status} />
      </span>
      {children}
    </span>
  )
}

export interface PanelProps {
  title?: string
  subtitle?: string
  /** Right-aligned header content, e.g. a ConnectionBadge. */
  actions?: ReactNode
  className?: string
  children: ReactNode
}

/** Card with an optional title row. The standard container for charts and widget groups. */
export function Panel({ title, subtitle, actions, className, children }: PanelProps) {
  return (
    <section className={`bp-panel${className ? ` ${className}` : ''}`}>
      {(title || actions) && (
        <header className="bp-panel-head">
          <div>
            {title && <h3 className="bp-panel-title">{title}</h3>}
            {subtitle && <p className="bp-panel-subtitle">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="bp-panel-body">{children}</div>
    </section>
  )
}

export interface StatusLampState {
  label: string
  status: Status
}

export interface StatusLampProps {
  tag: string
  label?: string
  /**
   * Map of tag value → what to show. Keys are compared as strings, so use
   * "true"/"false" for booleans and "0"/"1"/"2" for numeric state codes.
   * Defaults to Running (good) / Stopped (off) for boolean tags.
   */
  states?: Record<string, StatusLampState>
}

const BOOLEAN_STATES: Record<string, StatusLampState> = {
  true: { label: 'Running', status: 'good' },
  false: { label: 'Stopped', status: 'off' },
}

/** One row showing a discrete state (running/stopped, mode, fault code). */
export function StatusLamp({ tag, label, states }: StatusLampProps) {
  const { value, quality, meta } = useTag(tag)
  const resolved = resolveState(value, quality, states)
  return (
    <div className="bp-lamp">
      <span className="bp-lamp-label">{label ?? meta?.description ?? tag}</span>
      <StateChip status={resolved.status}>{resolved.label}</StateChip>
    </div>
  )
}

function resolveState(
  value: TagValue,
  quality: string,
  states?: Record<string, StatusLampState>,
): StatusLampState {
  if (value === null || quality === 'unknown') return { label: 'No data', status: 'stale' }
  if (quality === 'stale') return { label: 'Stale', status: 'stale' }
  if (quality === 'bad') return { label: 'Bad signal', status: 'stale' }
  const map = states ?? BOOLEAN_STATES
  return map[String(value)] ?? { label: String(value), status: 'neutral' }
}

/** Small pill showing whether live data is flowing. Put one in the dashboard header. */
export function ConnectionBadge() {
  const status = useConnection()
  if (status === 'open') return <span className="bp-conn"><span className="bp-status-good" style={{ display: 'inline-flex' }}><StatusIcon status="good" size={12} /></span>Live</span>
  if (status === 'connecting') return <span className="bp-conn"><span className="bp-status-stale" style={{ display: 'inline-flex' }}><StatusIcon status="stale" size={12} /></span>Connecting…</span>
  return <span className="bp-conn"><span className="bp-status-critical" style={{ display: 'inline-flex' }}><StatusIcon status="critical" size={12} /></span>Offline — retrying</span>
}
