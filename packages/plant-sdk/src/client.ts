import {
  TAGS_SOCKET_PATH,
  type ClientMessage,
  type HistoryPoint,
  type ServerMessage,
  type TagMeta,
  type TagSample,
} from './protocol'

export type ConnectionStatus = 'connecting' | 'open' | 'closed'
type Listener = () => void

interface PendingHistory {
  request: Extract<ClientMessage, { type: 'history' }>
  resolve: (points: HistoryPoint[]) => void
}

const EMPTY_META: TagMeta[] = []

/**
 * Single shared connection to the tag gateway. Connects lazily on first use,
 * reconnects with backoff, and re-subscribes after a drop. Every getter returns
 * a referentially stable value between changes so it is safe to use with
 * `useSyncExternalStore`.
 */
export class PlantClient {
  private ws: WebSocket | null = null
  private status: ConnectionStatus = 'connecting'
  private started = false
  private retry = 0
  private samples = new Map<string, TagSample>()
  private metaByName = new Map<string, TagMeta>()
  private metaList: TagMeta[] = EMPTY_META
  private tagListeners = new Map<string, Set<Listener>>()
  private statusListeners = new Set<Listener>()
  private metaListeners = new Set<Listener>()
  private pending = new Map<number, PendingHistory>()
  private nextId = 1

  private url(): string {
    const override = (globalThis as { __BULLET_TAGS_URL__?: string }).__BULLET_TAGS_URL__
    if (override) return override
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
    return `${scheme}://${location.host}${TAGS_SOCKET_PATH}`
  }

  private ensureStarted(): void {
    if (this.started || typeof WebSocket === 'undefined') return
    this.started = true
    this.open()
  }

  private open(): void {
    this.setStatus('connecting')
    const ws = new WebSocket(this.url())
    this.ws = ws
    ws.onopen = () => {
      this.retry = 0
      this.setStatus('open')
      const tags = [...this.tagListeners.keys()]
      if (tags.length) this.send({ type: 'subscribe', tags })
      for (const p of this.pending.values()) this.send(p.request)
    }
    ws.onmessage = (ev) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage
      } catch {
        return
      }
      this.handle(msg)
    }
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.ws = null
      this.setStatus('closed')
      // Values on screen are no longer live — say so rather than show them as current.
      for (const [name, s] of this.samples) {
        if (s.q !== 'stale') {
          this.samples.set(name, { ...s, q: 'stale' })
          this.notifyTag(name)
        }
      }
      const delay = Math.min(10_000, 500 * 2 ** this.retry++)
      setTimeout(() => this.open(), delay)
    }
    ws.onerror = () => ws.close()
  }

  private handle(msg: ServerMessage): void {
    switch (msg.type) {
      case 'hello':
      case 'tags':
        this.metaList = msg.tags
        this.metaByName = new Map(msg.tags.map((m) => [m.name, m]))
        for (const l of this.metaListeners) l()
        break
      case 'update':
        for (const [name, sample] of Object.entries(msg.values)) {
          this.samples.set(name, sample)
          this.notifyTag(name)
        }
        break
      case 'history': {
        const p = this.pending.get(msg.id)
        if (p) {
          this.pending.delete(msg.id)
          p.resolve(msg.points)
        }
        break
      }
    }
  }

  private send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  private setStatus(status: ConnectionStatus): void {
    if (this.status === status) return
    this.status = status
    for (const l of this.statusListeners) l()
  }

  private notifyTag(name: string): void {
    const set = this.tagListeners.get(name)
    if (set) for (const l of set) l()
  }

  /** Subscribe to one tag's samples. Returns an unsubscribe function. */
  subscribe(tag: string, listener: Listener): () => void {
    this.ensureStarted()
    let set = this.tagListeners.get(tag)
    if (!set) {
      set = new Set()
      this.tagListeners.set(tag, set)
      this.send({ type: 'subscribe', tags: [tag] })
    }
    set.add(listener)
    return () => {
      const current = this.tagListeners.get(tag)
      if (!current) return
      current.delete(listener)
      if (current.size === 0) {
        this.tagListeners.delete(tag)
        this.send({ type: 'unsubscribe', tags: [tag] })
      }
    }
  }

  getSample(tag: string): TagSample | undefined {
    return this.samples.get(tag)
  }

  subscribeStatus(listener: Listener): () => void {
    this.ensureStarted()
    this.statusListeners.add(listener)
    return () => this.statusListeners.delete(listener)
  }

  getStatus(): ConnectionStatus {
    return this.status
  }

  subscribeMeta(listener: Listener): () => void {
    this.ensureStarted()
    this.metaListeners.add(listener)
    return () => this.metaListeners.delete(listener)
  }

  getMeta(tag: string): TagMeta | undefined {
    return this.metaByName.get(tag)
  }

  getMetaList(): TagMeta[] {
    return this.metaList
  }

  /** Fetch buffered history for a numeric tag, downsampled to at most `maxPoints`. */
  history(tag: string, windowSec: number, maxPoints: number): Promise<HistoryPoint[]> {
    this.ensureStarted()
    const id = this.nextId++
    const request = { type: 'history', id, tag, windowSec, maxPoints } as const
    return new Promise((resolve) => {
      this.pending.set(id, { request, resolve })
      this.send(request)
    })
  }
}

export const plantClient = new PlantClient()
