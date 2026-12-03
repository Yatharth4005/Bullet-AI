import type { TagValue } from '@bullet/plant/protocol'
import type { SimSignal, SimTag, SimulatorSource } from '../../shared/types.ts'
import type { RunningSource, SourceContext } from '../hub.ts'

/** How much history to synthesize on start so trend charts are not empty on first open. */
const BACKFILL_SEC = 900

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Deterministic 0–1 value for an integer slot, so discrete states are stable within a dwell period. */
function slotRandom(seed: number, slot: number): number {
  let x = (seed ^ Math.imul(slot, 0x9e3779b1)) >>> 0
  x ^= x >>> 16
  x = Math.imul(x, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 0xffffffff
}

type Stepper = (tMs: number, dtSec: number) => TagValue

function createStepper(tag: SimTag): Stepper {
  const s: SimSignal = tag.signal
  const seed = hash(tag.name)
  switch (s.kind) {
    case 'sine': {
      const mid = (s.min + s.max) / 2
      const amp = (s.max - s.min) / 2
      const phase = (seed % 1000) / 1000
      const noise = (s.noise ?? 0.04) * (s.max - s.min)
      const period = Math.max(1, s.periodSec) * 1000
      return (t) => {
        const v = mid + amp * 0.85 * Math.sin(2 * Math.PI * (t / period + phase)) + (Math.random() - 0.5) * noise
        return round(Math.min(s.max, Math.max(s.min, v)))
      }
    }
    case 'walk': {
      const mid = (s.min + s.max) / 2
      let v = mid + ((seed % 100) / 100 - 0.5) * (s.max - s.min) * 0.4
      return (_t, dt) => {
        // Gentle pull toward the middle keeps the walk from pinning against a bound.
        v += (Math.random() - 0.5) * 2 * s.step * dt + (mid - v) * 0.01 * dt
        v = Math.min(s.max, Math.max(s.min, v))
        return round(v)
      }
    }
    case 'counter': {
      let total = 0
      const jitter = s.jitter ?? 0.2
      return (_t, dt) => {
        total += s.ratePerSec * dt * (1 + (Math.random() - 0.5) * 2 * jitter)
        if (s.resetAt && total >= s.resetAt) total = 0
        return round(total)
      }
    }
    case 'toggle': {
      const cycle = Math.max(1, s.onSec + s.offSec) * 1000
      const offset = seed % cycle
      return (t) => (t + offset) % cycle < s.onSec * 1000
    }
    case 'states': {
      const weights = s.values.map((_, i) => Math.max(0, s.weights?.[i] ?? 1))
      const total = weights.reduce((a, b) => a + b, 0) || 1
      const dwell = Math.max(1, s.dwellSec) * 1000
      return (t) => {
        let r = slotRandom(seed, Math.floor(t / dwell)) * total
        for (let i = 0; i < s.values.length; i++) {
          r -= weights[i]!
          if (r <= 0) return s.values[i]!
        }
        return s.values[s.values.length - 1] ?? null
      }
    }
    case 'constant':
      return () => s.value
  }
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000
}

function typeOf(signal: SimSignal): 'number' | 'boolean' | 'string' {
  if (signal.kind === 'toggle') return 'boolean'
  if (signal.kind === 'states') return signal.values.every((v) => typeof v === 'number') ? 'number' : 'string'
  if (signal.kind === 'constant') {
    return typeof signal.value === 'boolean' ? 'boolean' : typeof signal.value === 'string' ? 'string' : 'number'
  }
  return 'number'
}

export function startSimulator(config: SimulatorSource, ctx: SourceContext): RunningSource {
  const interval = Math.max(250, config.intervalMs || 1000)
  const steppers = config.tags.map((tag) => {
    const sig = tag.signal
    const ranged = sig.kind === 'sine' || sig.kind === 'walk' ? sig : undefined
    ctx.define({
      name: tag.name,
      description: tag.description,
      unit: tag.unit,
      min: tag.min ?? ranged?.min,
      max: tag.max ?? ranged?.max,
      type: typeOf(sig),
    })
    return { name: tag.name, step: createStepper(tag) }
  })

  const now = Date.now()
  const stepMs = Math.max(interval, 2000)
  for (let t = now - BACKFILL_SEC * 1000; t < now; t += stepMs) {
    for (const s of steppers) ctx.publish(s.name, s.step(t, stepMs / 1000), 'good', t)
  }

  let last = now
  const tick = () => {
    const t = Date.now()
    const dt = (t - last) / 1000
    last = t
    for (const s of steppers) ctx.publish(s.name, s.step(t, dt), 'good', t)
  }
  tick()
  const timer = setInterval(tick, interval)
  timer.unref?.()
  ctx.status('running', `Simulating ${steppers.length} tag${steppers.length === 1 ? '' : 's'}`)
  return { stop: () => clearInterval(timer) }
}
