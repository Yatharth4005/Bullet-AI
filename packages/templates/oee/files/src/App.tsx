import {
  ConnectionBadge,
  Meter,
  Panel,
  StateChip,
  StatusLamp,
  TrendChart,
  ValueTile,
  formatValue,
  useTagNumber,
  useTags,
  toNumber,
  type StatusLampState,
} from '@bullet/plant'

// Targets, in percent. An OEE of 85% is the usual world-class benchmark.
const OEE_TARGET = 85
const FACTORS = [
  { tag: 'line1.availability', label: 'Availability', limits: { lowLow: 80, low: 88 } },
  { tag: 'line1.performance', label: 'Performance', limits: { lowLow: 75, low: 85 } },
  { tag: 'line1.quality', label: 'Quality', limits: { lowLow: 95, low: 98 } },
]

const DOWNTIME = [
  { tag: 'line1.downtime.changeover', label: 'Changeover' },
  { tag: 'line1.downtime.jam', label: 'Jams and blockages' },
  { tag: 'line1.downtime.no_material', label: 'Waiting for material' },
  { tag: 'line1.downtime.maintenance', label: 'Unplanned maintenance' },
  { tag: 'line1.downtime.other', label: 'Other' },
]

const STATES: Record<string, StatusLampState> = {
  Running: { label: 'Running', status: 'good' },
  Changeover: { label: 'Changeover', status: 'warning' },
  Stopped: { label: 'Stopped', status: 'critical' },
}

/** OEE = availability × performance × quality. */
function OeeHeadline() {
  const a = useTagNumber('line1.availability')
  const p = useTagNumber('line1.performance')
  const q = useTagNumber('line1.quality')
  const oee = a !== null && p !== null && q !== null ? (a * p * q) / 10000 : null
  const gap = oee === null ? null : oee - OEE_TARGET
  return (
    <Panel title="Overall equipment effectiveness" subtitle="Line 1, live">
      <div className="flex items-baseline gap-2">
        <span className="text-6xl font-semibold tracking-tight">{oee === null ? '—' : oee.toFixed(1)}</span>
        <span className="text-xl text-ink-2">%</span>
      </div>
      <div className="mt-3 text-sm">
        {gap === null ? (
          <span className="text-ink-2">Waiting for data</span>
        ) : gap >= 0 ? (
          <StateChip status="good">
            {gap.toFixed(1)} points above the {OEE_TARGET}% target
          </StateChip>
        ) : (
          <StateChip status={gap < -10 ? 'critical' : 'warning'}>
            {Math.abs(gap).toFixed(1)} points below the {OEE_TARGET}% target
          </StateChip>
        )}
      </div>
      <div className="mt-6 flex flex-col gap-4">
        {FACTORS.map((f) => (
          <Meter key={f.tag} tag={f.tag} label={f.label} limits={f.limits} decimals={1} min={50} max={100} />
        ))}
      </div>
    </Panel>
  )
}

/** Shift output against target, with the share completed. */
function OutputProgress() {
  const good = useTagNumber('line1.good_count')
  const target = useTagNumber('line1.target_count')
  const share = good !== null && target ? Math.min(1, good / target) : 0
  return (
    <Panel title="Output this shift" subtitle="Good units against the shift target">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-semibold">{formatValue(good, 0)}</span>
          <span className="text-sm text-ink-2">of {formatValue(target, 0)} units</span>
        </div>
        <span className="text-sm tabular-nums text-ink-2">{(share * 100).toFixed(0)}%</span>
      </div>
      <div
        className="mt-3 h-2 rounded-full bg-track"
        role="progressbar"
        aria-label="Shift output against target"
        aria-valuemin={0}
        aria-valuemax={target ?? 0}
        aria-valuenow={good ?? 0}
      >
        <div className="h-full rounded-full bg-series-1 transition-[width] duration-500" style={{ width: `${share * 100}%` }} />
      </div>
    </Panel>
  )
}

/** Ranked bars: one measure, one color — the length carries the comparison. */
function DowntimeByReason() {
  const states = useTags(DOWNTIME.map((d) => d.tag))
  const rows = DOWNTIME.map((d) => ({ ...d, minutes: toNumber(states[d.tag]?.value ?? null) ?? 0 })).sort(
    (a, b) => b.minutes - a.minutes,
  )
  const max = Math.max(1, ...rows.map((r) => r.minutes))
  const total = rows.reduce((sum, r) => sum + r.minutes, 0)
  return (
    <Panel title="Downtime by reason" subtitle={`${total.toFixed(0)} minutes lost this shift`}>
      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.tag} className="grid grid-cols-[9.5rem_1fr_4rem] items-center gap-3 text-sm">
            <span className="truncate text-ink-2">{r.label}</span>
            <div className="h-4">
              <div
                className="h-full min-w-[2px] rounded-r-[4px] bg-series-1 transition-[width] duration-500"
                style={{ width: `${(r.minutes / max) * 100}%` }}
              />
            </div>
            <span className="text-right tabular-nums">{r.minutes.toFixed(0)} min</span>
          </div>
        ))}
      </div>
    </Panel>
  )
}

export default function App() {
  return (
    <main className="min-h-screen bg-page p-5 text-ink lg:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Line 1 — OEE</h1>
        <ConnectionBadge />
      </header>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4">
          <OeeHeadline />
          <DowntimeByReason />
        </div>
        <div className="flex flex-col gap-4 xl:col-span-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <ValueTile tag="line1.speed" decimals={0} />
            <ValueTile tag="line1.reject_count" decimals={0} trend={false} />
            <Panel>
              <StatusLamp tag="line1.state" label="Line state" states={STATES} />
            </Panel>
          </div>
          <OutputProgress />
          <Panel title="OEE factors" subtitle="Percent, last 15 minutes" className="flex-1">
            <TrendChart tags={FACTORS.map((f) => ({ tag: f.tag, label: f.label }))} windowSec={900} height={300} unit="%" decimals={1} />
          </Panel>
        </div>
      </div>
    </main>
  )
}
