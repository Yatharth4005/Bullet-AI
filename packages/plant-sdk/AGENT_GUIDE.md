# `@bullet/plant` — live plant data and industrial widgets

Everything is imported from `@bullet/plant`. The package connects to the Bullet tag
gateway on its own (same origin, auto-reconnect); there is no provider to mount and
nothing to configure. Data is read-only: there is no API for writing setpoints.

A **tag** is a named live signal such as `boiler1.steam_pressure`. Each sample has a
value (`number | boolean | string`), a timestamp and a quality (`good | bad | stale`).
Tags may carry metadata: `description`, `unit`, `min`, `max`. Widgets use that
metadata as defaults, so pass `label`, `unit`, `min`, `max` only to override it.

## Hooks

```ts
useTag(tag: string): { value: number | boolean | string | null; quality: 'good' | 'bad' | 'stale' | 'unknown'; ts: number | null; meta?: TagMeta }
useTagNumber(tag: string): number | null          // booleans read as 0/1
useTags(tags: string[]): Record<string, TagState> // several tags, keyed by name
useTagHistory(tag: string, opts?: { windowSec?: number; maxPoints?: number }): { t: number; v: number }[]
useTagList(): TagMeta[]                           // every tag the gateway knows
useConnection(): 'connecting' | 'open' | 'closed'
```

`value` is `null` until the first sample arrives — always handle that case. Use the
hooks for derived numbers (sums, ratios, OEE) and for custom visuals; use the
widgets below for everything they already cover.

## Helpers

```ts
type Limits = { lowLow?: number; low?: number; high?: number; highHigh?: number }
evaluateLimits(value, limits): 'normal' | 'warning' | 'critical'  // low/high warn, lowLow/highHigh are critical
formatValue(value, decimals?): string   // grouping + decimals; null renders as "—"
formatClock(epochMs, withSeconds): string
formatAge(epochMs): string              // "12s", "4 min", "2 h 05 min"
```

## Widgets

All widgets take a `tag` and render its live value. They stay neutral until a limit
is crossed, then show a status color together with an icon and a label.

| Widget | Use it for | Props |
|---|---|---|
| `<Panel title subtitle actions>` | The card around a chart or a group of widgets | `title?`, `subtitle?`, `actions?` (header right side), `className?`, `children` |
| `<ValueTile tag>` | One live number: KPI rows, key readings. Has its own card chrome — do not wrap it in a Panel | `label?`, `unit?`, `decimals?`, `limits?`, `trend?` (sparkline, default on), `size?: 'md' \| 'lg'` (one `lg` per view at most) |
| `<TrendChart tags>` | Change over time for 1–8 tags **in the same unit** | `tags: (string \| { tag, label? })[]`, `windowSec?` (600), `height?` (220), `unit?`, `decimals?`, `min?`, `max?`, `limits?` (threshold lines), `label?` |
| `<Gauge tag>` | A few headline readings against a range | `label?`, `unit?`, `decimals?`, `min?`, `max?`, `limits?` |
| `<Meter tag>` | Rows of similar readings against a range | same as Gauge |
| `<Tank tag>` | Tank, silo and hopper levels | same as Gauge |
| `<StatusLamp tag>` | A discrete state: running/stopped, mode, fault code | `label?`, `states?: Record<string, { label, status }>` — keys are the value as a string (`"true"`, `"false"`, `"0"`, `"2"`); `status` is `'good' \| 'warning' \| 'serious' \| 'critical' \| 'neutral' \| 'off'` |
| `<AlarmList rules>` | Active alarms, most severe first | `rules: { tag, label, limits? , when?, severity? }[]`, `emptyText?` |
| `<Sparkline tag>` | A bare trend inside a custom tile | `windowSec?` |
| `<ConnectionBadge />` | "Live / Offline" pill for the page header | — |
| `<StateChip status>` | Icon + label marker for custom status displays | `status`, `children` |

Stack several `<StatusLamp>` rows directly inside one `<Panel>`; they draw their own dividers.

## Example

```tsx
import { AlarmList, ConnectionBadge, Gauge, Panel, StatusLamp, TrendChart, ValueTile, useTagNumber } from '@bullet/plant'

const PRESSURE_LIMITS = { low: 8, high: 14, highHigh: 16 }

export default function App() {
  const steam = useTagNumber('boiler1.steam_flow')
  const fuel = useTagNumber('boiler1.fuel_flow')
  const ratio = steam !== null && fuel ? steam / fuel : null
  return (
    <main className="min-h-screen bg-page p-6 text-ink">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Boiler house</h1>
        <ConnectionBadge />
      </header>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ValueTile tag="boiler1.steam_pressure" limits={PRESSURE_LIMITS} />
        <ValueTile tag="boiler1.steam_flow" />
        <ValueTile tag="boiler1.feedwater_temp" />
        <div className="rounded-[10px] border border-line bg-surface p-4">
          <div className="text-[13px] text-ink-2">Steam-to-fuel ratio</div>
          <div className="text-3xl font-semibold">{ratio === null ? '—' : ratio.toFixed(1)}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel title="Steam pressure" subtitle="Last 10 minutes, bar" className="xl:col-span-2">
          <TrendChart tags={['boiler1.steam_pressure']} limits={PRESSURE_LIMITS} />
        </Panel>
        <Panel title="Alarms">
          <AlarmList rules={[{ tag: 'boiler1.steam_pressure', label: 'Boiler 1 steam pressure', limits: PRESSURE_LIMITS }]} />
        </Panel>
      </div>
    </main>
  )
}
```

## Theme

The package defines these CSS variables, with light and dark values, and the project
maps them to Tailwind colors in `src/index.css`:

| Tailwind class stem | Variable | Role |
|---|---|---|
| `page` | `--bp-page` | page background |
| `surface` | `--bp-surface` | card background |
| `ink` / `ink-2` | `--bp-text` / `--bp-text-2` | primary / secondary text |
| `line` | `--bp-border` | card borders |
| `grid` | `--bp-grid` | hairline dividers |
| `series-1` … `series-8` | `--bp-series-N` | chart series, fixed order |
| `good` `warning` `serious` `critical` | `--bp-good` … | **status only** |

So write `bg-page`, `bg-surface`, `text-ink`, `text-ink-2`, `border-line`. The page
follows the OS light/dark setting; `<html data-theme="dark">` (or `"light"`) in
`index.html` pins one. Control-room wall screens are usually pinned dark.

## Rules for plant displays

- **Grey by default, color for abnormal.** Normal operation should look calm. Status
  colors mean something is wrong (or confirmed good) and always come with an icon and
  a label — never use red, amber or green as decoration or as a series color.
- **One y-axis per chart.** Tags in different units go in separate charts, side by side.
- **Show the unit** next to every number, and never show a number without a label.
- **Lead with what the operator must act on**: alarms and out-of-range values first,
  detail second. One headline number per view at most.
- **Do not invent data.** Only use tags that exist (`list_tags`). If the user needs a
  signal that does not exist yet, add a simulated tag for it and tell them it is simulated.
- Text is never colored with a series color; put a colored key next to it instead.
