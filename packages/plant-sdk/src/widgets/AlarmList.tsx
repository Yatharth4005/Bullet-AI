import { useEffect, useRef, useState } from 'react'
import { describeLimit, evaluateLimits, formatAge, formatValue, type Limits } from '../format'
import { toNumber, useTags } from '../hooks'
import { StatusIcon } from './basic'

export interface AlarmRule {
  tag: string
  /** What the operator should read, e.g. "Boiler 1 drum pressure". */
  label: string
  /** For numeric tags: alarm when a limit is crossed. */
  limits?: Limits
  /** For discrete tags: alarm when the value equals this (compared as strings). */
  when?: boolean | number | string
  /** Severity for `when` rules. Default 'critical'. */
  severity?: 'warning' | 'critical'
}

export interface AlarmListProps {
  rules: AlarmRule[]
  /** Text shown when nothing is in alarm. */
  emptyText?: string
}

interface ActiveAlarm {
  key: string
  label: string
  detail: string
  severity: 'warning' | 'critical'
  since: number
}

/** Active alarms, most severe first, each with how long it has been active. */
export function AlarmList({ rules, emptyText = 'No active alarms' }: AlarmListProps) {
  const states = useTags(rules.map((r) => r.tag))
  const since = useRef(new Map<string, number>())
  const [, tick] = useState(0)

  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(id)
  }, [])

  const active: ActiveAlarm[] = []
  const seen = new Set<string>()
  rules.forEach((rule, i) => {
    const s = states[rule.tag]
    if (!s || s.quality !== 'good') return
    let severity: 'warning' | 'critical' | null = null
    let detail = ''
    if (rule.limits) {
      const num = toNumber(s.value)
      const state = evaluateLimits(num, rule.limits)
      if (state !== 'normal') {
        severity = state
        detail = `${describeLimit(num, rule.limits)} · ${formatValue(s.value)}${s.meta?.unit ? ` ${s.meta.unit}` : ''}`
      }
    } else if (rule.when !== undefined && String(s.value) === String(rule.when)) {
      severity = rule.severity ?? 'critical'
      detail = formatValue(s.value)
    }
    if (!severity) return
    const key = `${i}:${rule.tag}`
    seen.add(key)
    if (!since.current.has(key)) since.current.set(key, s.ts ?? Date.now())
    active.push({ key, label: rule.label, detail, severity, since: since.current.get(key)! })
  })
  for (const key of since.current.keys()) if (!seen.has(key)) since.current.delete(key)

  active.sort((a, b) => (a.severity === b.severity ? a.since - b.since : a.severity === 'critical' ? -1 : 1))

  if (!active.length) {
    return (
      <div className="bp-alarms">
        <div className="bp-alarms-empty">
          <span className="bp-status-good" style={{ display: 'inline-flex' }}>
            <StatusIcon status="good" />
          </span>
          {emptyText}
        </div>
      </div>
    )
  }
  return (
    <div className="bp-alarms" role="list" aria-label="Active alarms">
      {active.map((a) => (
        <div key={a.key} className="bp-alarm" role="listitem">
          <span className={`bp-status-${a.severity}`} style={{ display: 'inline-flex' }} title={a.severity === 'critical' ? 'Critical' : 'Warning'}>
            <StatusIcon status={a.severity} size={16} />
          </span>
          <div className="bp-alarm-text">
            <div className="bp-alarm-label">{a.label}</div>
            <div className="bp-alarm-detail">
              {a.severity === 'critical' ? 'Critical' : 'Warning'} · {a.detail}
            </div>
          </div>
          <span className="bp-alarm-age">{formatAge(a.since)}</span>
        </div>
      ))}
    </div>
  )
}
