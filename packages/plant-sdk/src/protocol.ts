/**
 * Wire protocol between a dashboard (browser) and the Bullet tag gateway.
 * Transport: one WebSocket at `/__bullet/tags` on the page's own origin.
 * The gateway is read-only by design — there is no write/setpoint message.
 */

export type TagValue = number | boolean | string | null

/** good: fresh from the source. bad: source reported an error. stale: no longer updating. */
export type Quality = 'good' | 'bad' | 'stale'

export interface TagSample {
  /** value */
  v: TagValue
  /** source timestamp, epoch ms */
  t: number
  /** quality */
  q: Quality
}

export interface TagMeta {
  name: string
  description?: string
  unit?: string
  /** expected engineering range, used for default gauge/meter scaling */
  min?: number
  max?: number
  type: 'number' | 'boolean' | 'string'
  /** id of the source that produces this tag */
  source: string
}

/** [epoch ms, value] */
export type HistoryPoint = [number, number]

export type ClientMessage =
  | { type: 'subscribe'; tags: string[] }
  | { type: 'unsubscribe'; tags: string[] }
  | { type: 'history'; id: number; tag: string; windowSec: number; maxPoints: number }

export type ServerMessage =
  | { type: 'hello'; tags: TagMeta[] }
  | { type: 'tags'; tags: TagMeta[] }
  | { type: 'update'; values: Record<string, TagSample> }
  | { type: 'history'; id: number; tag: string; points: HistoryPoint[] }

export const TAGS_SOCKET_PATH = '/__bullet/tags'
