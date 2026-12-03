import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { plantClient, type ConnectionStatus } from './client'
import type { Quality, TagMeta, TagValue } from './protocol'

export interface TagState {
  /** Latest value, or null before the first sample arrives. */
  value: TagValue
  /** 'unknown' until the first sample arrives. */
  quality: Quality | 'unknown'
  /** Source timestamp (epoch ms) of the latest sample. */
  ts: number | null
  /** Unit, range and description, when the source provides them. */
  meta: TagMeta | undefined
}

const subscribeMeta = (l: () => void) => plantClient.subscribeMeta(l)
const subscribeStatus = (l: () => void) => plantClient.subscribeStatus(l)
const noopSubscribe = () => () => {}

/** Live value of one tag. Re-renders only when that tag changes. */
export function useTag(tag: string): TagState {
  const subscribe = useCallback((l: () => void) => (tag ? plantClient.subscribe(tag, l) : noopSubscribe()), [tag])
  const sample = useSyncExternalStore(subscribe, () => plantClient.getSample(tag))
  const meta = useSyncExternalStore(subscribeMeta, () => plantClient.getMeta(tag))
  return {
    value: sample?.v ?? null,
    quality: sample?.q ?? 'unknown',
    ts: sample?.t ?? null,
    meta,
  }
}

/** Live numeric value of one tag (booleans read as 0/1), or null when unavailable. */
export function useTagNumber(tag: string): number | null {
  return toNumber(useTag(tag).value)
}

/** Live values of several tags at once, keyed by tag name. */
export function useTags(tags: readonly string[]): Record<string, TagState> {
  const key = tags.join('\u0000')
  const version = useRef(0)
  const subscribe = useCallback(
    (l: () => void) => {
      const bump = () => {
        version.current++
        l()
      }
      const offs = key.split('\u0000').filter(Boolean).map((t) => plantClient.subscribe(t, bump))
      offs.push(plantClient.subscribeMeta(bump))
      return () => offs.forEach((off) => off())
    },
    [key],
  )
  useSyncExternalStore(subscribe, () => version.current)
  const out: Record<string, TagState> = {}
  for (const tag of tags) {
    const s = plantClient.getSample(tag)
    out[tag] = {
      value: s?.v ?? null,
      quality: s?.q ?? 'unknown',
      ts: s?.t ?? null,
      meta: plantClient.getMeta(tag),
    }
  }
  return out
}

/** Every tag the gateway currently knows about. */
export function useTagList(): TagMeta[] {
  return useSyncExternalStore(subscribeMeta, () => plantClient.getMetaList())
}

/** Gateway connection status: 'connecting' | 'open' | 'closed'. */
export function useConnection(): ConnectionStatus {
  return useSyncExternalStore(subscribeStatus, () => plantClient.getStatus())
}

export interface HistoryOptions {
  /** How far back to show, in seconds. Default 600 (10 minutes). */
  windowSec?: number
  /** Upper bound on points kept. Default 240. */
  maxPoints?: number
}

export interface TrendPoint {
  t: number
  v: number
}

/**
 * Rolling history of a numeric tag: loads what the gateway has buffered, then
 * keeps appending live samples and dropping points older than the window.
 */
export function useTagHistory(tag: string, options: HistoryOptions = {}): TrendPoint[] {
  const windowSec = options.windowSec ?? 600
  const maxPoints = options.maxPoints ?? 240
  const [points, setPoints] = useState<TrendPoint[]>([])
  const status = useConnection()

  useEffect(() => {
    if (status !== 'open' || !tag) return
    let cancelled = false
    const windowMs = windowSec * 1000
    const spacing = windowMs / maxPoints

    plantClient.history(tag, windowSec, maxPoints).then((raw) => {
      if (cancelled) return
      setPoints((live) => merge(raw.map(([t, v]) => ({ t, v })), live, windowMs))
    })

    const off = plantClient.subscribe(tag, () => {
      const s = plantClient.getSample(tag)
      const v = s ? toNumber(s.v) : null
      if (!s || v === null || s.q === 'stale') return
      setPoints((prev) => {
        const last = prev[prev.length - 1]
        if (last && s.t <= last.t) return prev
        const next = prev.slice()
        // Keep the newest value current without exceeding the point budget.
        const beforeLast = next[next.length - 2]
        if (last && beforeLast && s.t - beforeLast.t < spacing) next[next.length - 1] = { t: s.t, v }
        else next.push({ t: s.t, v })
        const cutoff = s.t - windowMs
        let start = 0
        while (start < next.length && next[start]!.t < cutoff) start++
        return start ? next.slice(start) : next
      })
    })
    return () => {
      cancelled = true
      off()
    }
  }, [tag, windowSec, maxPoints, status])

  return points
}

function merge(history: TrendPoint[], live: TrendPoint[], windowMs: number): TrendPoint[] {
  const lastHist = history[history.length - 1]
  const tail = lastHist ? live.filter((p) => p.t > lastHist.t) : live
  const all = history.concat(tail)
  const newest = all[all.length - 1]
  if (!newest) return all
  const cutoff = newest.t - windowMs
  return all.filter((p) => p.t >= cutoff)
}

export function toNumber(value: TagValue): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value ? 1 : 0
  return null
}
