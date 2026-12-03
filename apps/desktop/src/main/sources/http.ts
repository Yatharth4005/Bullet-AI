import type { HttpSource } from '../../shared/types.ts'
import { errorMessage, type RunningSource, type SourceContext } from '../hub.ts'
import { readPath, toTagValue, valueType } from './util.ts'

/** Polls a JSON endpoint and maps fields to tags by dot path. */
export function startHttpSource(config: HttpSource, ctx: SourceContext): RunningSource {
  const interval = Math.max(1000, config.intervalMs || 5000)
  const defined = new Set<string>()
  let stopped = false
  let inFlight: AbortController | null = null

  const poll = async () => {
    if (stopped || inFlight) return
    inFlight = new AbortController()
    const timeout = setTimeout(() => inFlight?.abort(), Math.min(interval, 15_000))
    try {
      const res = await fetch(config.url, { headers: config.headers, signal: inFlight.signal })
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`)
      const body: unknown = await res.json()
      if (stopped) return
      let hits = 0
      for (const map of config.tags) {
        const value = toTagValue(readPath(body, map.jsonPath))
        if (value === undefined) continue
        if (!defined.has(map.tag)) {
          defined.add(map.tag)
          ctx.define({ name: map.tag, unit: map.unit, description: map.description, type: valueType(value) })
        }
        ctx.publish(map.tag, value)
        hits++
      }
      if (hits) ctx.status('running', `Polling every ${Math.round(interval / 1000)}s · ${hits} tag${hits === 1 ? '' : 's'}`)
      else ctx.status('error', 'Response received, but none of the configured paths matched')
    } catch (err) {
      if (!stopped) ctx.status('error', errorMessage(err))
    } finally {
      clearTimeout(timeout)
      inFlight = null
    }
  }

  void poll()
  const timer = setInterval(() => void poll(), interval)
  timer.unref?.()
  return {
    stop: () => {
      stopped = true
      clearInterval(timer)
      inFlight?.abort()
    },
  }
}
