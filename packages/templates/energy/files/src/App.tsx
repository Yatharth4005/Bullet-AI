import {
  ConnectionBadge,
  Meter,
  Panel,
  StateChip,
  TrendChart,
  ValueTile,
  evaluateLimits,
  toNumber,
  useTags,
} from '@bullet/plant'

/** Contracted maximum demand. Going over it usually means a penalty on the bill. */
const CONTRACT_KW = 850
const DEMAND_LIMITS = { high: CONTRACT_KW * 0.9, highHigh: CONTRACT_KW }
const POWER_FACTOR_LIMITS = { lowLow: 0.85, low: 0.9 }
const VOLTAGE_LIMITS = { lowLow: 395, low: 400, high: 425, highHigh: 430 }

const AREAS = [
  { tag: 'energy.process.power', label: 'Process lines', capacity: 600 },
  { tag: 'energy.hvac.power', label: 'HVAC and chillers', capacity: 300 },
  { tag: 'energy.air.power', label: 'Compressed air', capacity: 200 },
  { tag: 'energy.lighting.power', label: 'Lighting and offices', capacity: 80 },
]

/** Site demand is the sum of the metered areas. */
function Demand() {
  const states = useTags(AREAS.map((a) => a.tag))
  const values = AREAS.map((a) => toNumber(states[a.tag]?.value ?? null))
  const total = values.every((v) => v !== null) ? values.reduce<number>((sum, v) => sum + (v ?? 0), 0) : null
  const state = evaluateLimits(total, DEMAND_LIMITS)
  const share = total === null ? 0 : Math.min(1, total / CONTRACT_KW)
  const fill = state === 'critical' ? 'bg-critical' : state === 'warning' ? 'bg-warning' : 'bg-series-1'
  return (
    <Panel title="Site demand" subtitle={`Against the ${CONTRACT_KW} kW contract limit`}>
      <div className="flex items-baseline gap-2">
        <span className="text-6xl font-semibold tracking-tight">{total === null ? '—' : total.toFixed(0)}</span>
        <span className="text-xl text-ink-2">kW</span>
      </div>
      <div className="mt-3 text-sm">
        {total === null ? (
          <span className="text-ink-2">Waiting for data</span>
        ) : state === 'critical' ? (
          <StateChip status="critical">Over the contract limit by {(total - CONTRACT_KW).toFixed(0)} kW</StateChip>
        ) : state === 'warning' ? (
          <StateChip status="warning">Within {(CONTRACT_KW - total).toFixed(0)} kW of the contract limit</StateChip>
        ) : (
          <span className="text-ink-2">{(CONTRACT_KW - total).toFixed(0)} kW of headroom</span>
        )}
      </div>
      <div
        className="relative mt-5 h-2 rounded-full bg-track"
        role="meter"
        aria-label="Site demand against contract limit"
        aria-valuemin={0}
        aria-valuemax={CONTRACT_KW}
        aria-valuenow={total ?? undefined}
      >
        <div className={`h-full rounded-full transition-[width] duration-500 ${fill}`} style={{ width: `${share * 100}%` }} />
        <span className="absolute -bottom-1 -top-1 w-0.5 rounded bg-ink-2" style={{ left: '90%' }} />
      </div>
      <div className="mt-2 flex justify-between text-xs tabular-nums text-ink-2">
        <span>0</span>
        <span>{CONTRACT_KW} kW</span>
      </div>
      <h4 className="mb-4 mt-7 border-t border-grid pt-5 text-sm font-semibold">Load against installed capacity</h4>
      <div className="flex flex-col gap-4">
        {AREAS.map((a) => (
          <Meter key={a.tag} tag={a.tag} label={a.label} min={0} max={a.capacity} decimals={0} limits={{ high: a.capacity * 0.9 }} />
        ))}
      </div>
    </Panel>
  )
}

export default function App() {
  return (
    <main className="min-h-screen bg-page p-5 text-ink lg:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Energy monitor</h1>
        <ConnectionBadge />
      </header>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Demand />
        <Panel title="Power by area" subtitle="kW, last 15 minutes" className="xl:col-span-2">
          <TrendChart tags={AREAS.map((a) => ({ tag: a.tag, label: a.label }))} windowSec={900} height={360} unit="kW" decimals={0} />
        </Panel>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ValueTile tag="energy.today" decimals={0} trend={false} />
        <ValueTile tag="energy.power_factor" decimals={2} limits={POWER_FACTOR_LIMITS} />
        <ValueTile tag="energy.voltage" decimals={0} limits={VOLTAGE_LIMITS} />
        <ValueTile tag="energy.frequency" decimals={2} />
      </div>
    </main>
  )
}
