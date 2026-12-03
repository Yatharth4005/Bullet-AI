import {
  AlarmList,
  ConnectionBadge,
  Gauge,
  Panel,
  StatusLamp,
  TrendChart,
  ValueTile,
  type AlarmRule,
  type StatusLampState,
} from '@bullet/plant'
import { useEffect, useState } from 'react'

// Alarm limits, in each signal's own unit. Adjust these to your process.
const STEAM_LIMITS = { lowLow: 9, low: 9.5, high: 12.5, highHigh: 13.2 }
const AIR_LIMITS = { lowLow: 6.2, low: 6.4 }
const CHW_LIMITS = { high: 8, highHigh: 9 }

const LINE_STATES: Record<string, StatusLampState> = {
  Running: { label: 'Running', status: 'good' },
  Idle: { label: 'Idle', status: 'off' },
  Fault: { label: 'Fault', status: 'critical' },
}

const LINES = [
  { state: 'line1.state', rate: 'line1.rate', name: 'Line 1 — Filling' },
  { state: 'line2.state', rate: 'line2.rate', name: 'Line 2 — Packaging' },
  { state: 'line3.state', rate: 'line3.rate', name: 'Line 3 — Palletizing' },
]

const ALARMS: AlarmRule[] = [
  ...LINES.map((l) => ({ tag: l.state, label: `${l.name} stopped on fault`, when: 'Fault' })),
  { tag: 'utilities.steam_pressure', label: 'Steam header pressure', limits: STEAM_LIMITS },
  { tag: 'utilities.air_pressure', label: 'Compressed air pressure', limits: AIR_LIMITS },
  { tag: 'utilities.chw_supply_temp', label: 'Chilled water supply temperature', limits: CHW_LIMITS },
]

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <span className="text-sm tabular-nums text-ink-2">
      {now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
      {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
    </span>
  )
}

export default function App() {
  return (
    <main className="min-h-screen bg-page p-5 text-ink lg:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Plant overview</h1>
        <div className="flex items-center gap-4">
          <Clock />
          <ConnectionBadge />
        </div>
      </header>

      {/* What needs attention comes first; detail follows. */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel title="Active alarms" className="xl:col-span-2">
          <AlarmList rules={ALARMS} emptyText="No active alarms — all monitored values are within limits" />
        </Panel>
        <Panel title="Line status">
          {LINES.map((l) => (
            <StatusLamp key={l.state} tag={l.state} label={l.name} states={LINE_STATES} />
          ))}
        </Panel>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ValueTile tag="plant.production_today" decimals={0} trend={false} />
        {LINES.map((l) => (
          <ValueTile key={l.rate} tag={l.rate} label={`${l.name.split(' — ')[0]} output`} decimals={0} />
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel title="Line output" subtitle="Units per minute, last 15 minutes" className="xl:col-span-2">
          <TrendChart tags={LINES.map((l) => l.rate)} windowSec={900} height={240} decimals={0} />
        </Panel>
        <Panel title="Site power" subtitle="kW, last 15 minutes">
          <TrendChart tags={['plant.power']} windowSec={900} height={240} decimals={0} />
        </Panel>
      </div>

      <Panel title="Utilities" className="mt-4">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          <Gauge tag="utilities.steam_pressure" limits={STEAM_LIMITS} />
          <Gauge tag="utilities.air_pressure" limits={AIR_LIMITS} />
          <Gauge tag="utilities.chw_supply_temp" limits={CHW_LIMITS} />
        </div>
      </Panel>
    </main>
  )
}
