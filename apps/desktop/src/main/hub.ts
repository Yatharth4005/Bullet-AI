import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type WebSocket } from 'ws'
import type {
  ClientMessage,
  HistoryPoint,
  Quality,
  ServerMessage,
  TagMeta,
  TagSample,
  TagValue,
} from '@bullet/plant/protocol'
import type { LiveTag, SourceConfig, SourceStatus } from '../shared/types.ts'
import { startHttpSource } from './sources/http.ts'
import { startMqttSource } from './sources/mqtt.ts'
import { startSimulator } from './sources/simulator.ts'

export type TagDef = Omit<TagMeta, 'source'>

/** What a data source is given to talk to the hub. */
export interface SourceContext {
  /** Declare (or re-declare) a tag's metadata. */
  define(tag: TagDef): void
  publish(name: string, value: TagValue, quality?: Quality, t?: number): void
  status(state: SourceStatus['state'], message?: string): void
}

export interface RunningSource {
  stop(): void
}

const FLUSH_MS = 250
/** One history sample per tag per second, two hours deep. */
const HISTORY_RESOLUTION_MS = 1000
const HISTORY_CAP = 7200

interface History {
  t: number[]
  v: number[]
}

interface Client {
  ws: WebSocket
  tags: Set<string>
}

interface SourceEntry {
  config: SourceConfig
  fingerprint: string
  running: RunningSource
  status: SourceStatus
  tags: Set<string>
}

/**
 * Per-project tag gateway. Sources push samples in; dashboards subscribe over a
 * WebSocket and receive batched updates. Read-only: nothing here writes to a device.
 */
export class TagHub {
  private meta = new Map<string, TagMeta>()
  private values = new Map<string, TagSample>()
  private history = new Map<string, History>()
  private clients = new Set<Client>()
  private dirty = new Set<string>()
  private metaDirty = false
  private sources = new Map<string, SourceEntry>()
  private wss = new WebSocketServer({ noServer: true })
  private timer: NodeJS.Timeout

  constructor() {
    this.timer = setInterval(() => this.flush(), FLUSH_MS)
    this.timer.unref?.()
  }

  // ---- sources ----

  /** Reconcile running sources with the given configs: start new, restart changed, stop removed. */
  setSources(configs: SourceConfig[]): void {
    const wanted = new Map(configs.filter((c) => c.enabled).map((c) => [c.id, c]))
    for (const [id, entry] of this.sources) {
      const next = wanted.get(id)
      if (!next || JSON.stringify(next) !== entry.fingerprint) this.stopSource(id)
    }
    for (const [id, config] of wanted) {
      if (!this.sources.has(id)) this.startSource(config)
    }
  }

  private startSource(config: SourceConfig): void {
    const entry: SourceEntry = {
      config,
      fingerprint: JSON.stringify(config),
      running: { stop() {} },
      status: { id: config.id, state: 'connecting', tagCount: 0 },
      tags: new Set(),
    }
    this.sources.set(config.id, entry)
    const ctx: SourceContext = {
      define: (tag) => {
        if (this.sources.get(config.id) !== entry) return
        const owner = this.meta.get(tag.name)?.source
        if (owner && owner !== config.id) return // first source to claim a name keeps it
        this.meta.set(tag.name, { ...tag, source: config.id })
        entry.tags.add(tag.name)
        entry.status.tagCount = entry.tags.size
        this.metaDirty = true
      },
      publish: (name, value, quality = 'good', t = Date.now()) => {
        if (this.sources.get(config.id) !== entry || !entry.tags.has(name)) return
        this.record(name, { v: value, t, q: quality })
      },
      status: (state, message) => {
        if (this.sources.get(config.id) !== entry) return
        entry.status = { ...entry.status, state, message }
        if (state === 'error') this.markStale(entry.tags)
      },
    }
    try {
      entry.running =
        config.type === 'simulator'
          ? startSimulator(config, ctx)
          : config.type === 'mqtt'
            ? startMqttSource(config, ctx)
            : startHttpSource(config, ctx)
    } catch (err) {
      entry.status = { ...entry.status, state: 'error', message: errorMessage(err) }
    }
  }

  private stopSource(id: string): void {
    const entry = this.sources.get(id)
    if (!entry) return
    this.sources.delete(id)
    try {
      entry.running.stop()
    } catch {
      // a source failing to shut down must not block the others
    }
    for (const name of entry.tags) {
      this.meta.delete(name)
      this.values.delete(name)
      this.history.delete(name)
      this.dirty.delete(name)
    }
    this.metaDirty = true
  }

  private markStale(tags: Iterable<string>): void {
    for (const name of tags) {
      const s = this.values.get(name)
      if (s && s.q !== 'stale') {
        this.values.set(name, { ...s, q: 'stale' })
        this.dirty.add(name)
      }
    }
  }

  private record(name: string, sample: TagSample): void {
    this.values.set(name, sample)
    this.dirty.add(name)
    const num = typeof sample.v === 'number' ? sample.v : typeof sample.v === 'boolean' ? Number(sample.v) : null
    if (num === null || !Number.isFinite(num) || sample.q !== 'good') return
    let h = this.history.get(name)
    if (!h) this.history.set(name, (h = { t: [], v: [] }))
    const last = h.t.length - 1
    if (last >= 0 && sample.t - h.t[last]! < HISTORY_RESOLUTION_MS) {
      if (sample.t >= h.t[last]!) h.v[last] = num
      return
    }
    h.t.push(sample.t)
    h.v.push(num)
    if (h.t.length > HISTORY_CAP + 512) {
      h.t.splice(0, h.t.length - HISTORY_CAP)
      h.v.splice(0, h.v.length - HISTORY_CAP)
    }
  }

  // ---- queries ----

  listTags(): LiveTag[] {
    return [...this.meta.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((m) => ({ ...m, sample: this.values.get(m.name) }))
  }

  statuses(): SourceStatus[] {
    return [...this.sources.values()].map((e) => e.status)
  }

  /** Buffered history for a tag, bucket-averaged down to at most `maxPoints`. */
  getHistory(tag: string, windowSec: number, maxPoints: number): HistoryPoint[] {
    const h = this.history.get(tag)
    if (!h || !h.t.length) return []
    const end = h.t[h.t.length - 1]!
    const from = end - windowSec * 1000
    let start = 0
    while (start < h.t.length && h.t[start]! < from) start++
    const count = h.t.length - start
    const limit = Math.max(1, Math.min(2000, Math.floor(maxPoints)))
    if (count <= limit) {
      const out: HistoryPoint[] = []
      for (let i = start; i < h.t.length; i++) out.push([h.t[i]!, h.v[i]!])
      return out
    }
    const out: HistoryPoint[] = []
    const per = count / limit
    for (let b = 0; b < limit; b++) {
      const lo = start + Math.floor(b * per)
      const hi = Math.min(h.t.length, start + Math.floor((b + 1) * per))
      if (hi <= lo) continue
      let sum = 0
      for (let i = lo; i < hi; i++) sum += h.v[i]!
      out.push([h.t[hi - 1]!, sum / (hi - lo)])
    }
    return out
  }

  // ---- websocket ----

  /** Attach to an HTTP server's `upgrade` event for the tags socket path. */
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.wss.handleUpgrade(req, socket, head, (ws) => this.accept(ws))
  }

  private accept(ws: WebSocket): void {
    const client: Client = { ws, tags: new Set() }
    this.clients.add(client)
    this.sendTo(client, { type: 'hello', tags: [...this.meta.values()] })
    ws.on('message', (raw) => {
      let msg: ClientMessage
      try {
        msg = JSON.parse(String(raw)) as ClientMessage
      } catch {
        return
      }
      this.onClientMessage(client, msg)
    })
    ws.on('close', () => this.clients.delete(client))
    ws.on('error', () => this.clients.delete(client))
  }

  private onClientMessage(client: Client, msg: ClientMessage): void {
    if (msg.type === 'subscribe' && Array.isArray(msg.tags)) {
      const values: Record<string, TagSample> = {}
      for (const tag of msg.tags) {
        if (typeof tag !== 'string') continue
        client.tags.add(tag)
        const s = this.values.get(tag)
        if (s) values[tag] = s
      }
      if (Object.keys(values).length) this.sendTo(client, { type: 'update', values })
    } else if (msg.type === 'unsubscribe' && Array.isArray(msg.tags)) {
      for (const tag of msg.tags) client.tags.delete(tag)
    } else if (msg.type === 'history' && typeof msg.tag === 'string') {
      const points = this.getHistory(msg.tag, Number(msg.windowSec) || 600, Number(msg.maxPoints) || 240)
      this.sendTo(client, { type: 'history', id: msg.id, tag: msg.tag, points })
    }
  }

  private sendTo(client: Client, msg: ServerMessage): void {
    if (client.ws.readyState === client.ws.OPEN) client.ws.send(JSON.stringify(msg))
  }

  private flush(): void {
    if (this.metaDirty) {
      this.metaDirty = false
      const tags = [...this.meta.values()]
      for (const c of this.clients) this.sendTo(c, { type: 'tags', tags })
    }
    if (!this.dirty.size) return
    const changed = [...this.dirty]
    this.dirty.clear()
    for (const c of this.clients) {
      let values: Record<string, TagSample> | null = null
      for (const name of changed) {
        if (!c.tags.has(name)) continue
        const s = this.values.get(name)
        if (s) (values ??= {})[name] = s
      }
      if (values) this.sendTo(c, { type: 'update', values })
    }
  }

  dispose(): void {
    clearInterval(this.timer)
    for (const id of [...this.sources.keys()]) this.stopSource(id)
    for (const c of this.clients) c.ws.terminate()
    this.clients.clear()
    this.wss.close()
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
