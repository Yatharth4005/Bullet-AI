import type { TagValue } from '@bullet/plant/protocol'

/** Read `a.b[0].c` out of a parsed JSON value. Returns undefined when any step is missing. */
export function readPath(root: unknown, path: string): unknown {
  let current: unknown = root
  for (const part of path.split(/[.[\]]+/).filter(Boolean)) {
    if (current === null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

/** Coerce a decoded payload value to something a tag can hold. Numeric strings become numbers. */
export function toTagValue(raw: unknown): TagValue | undefined {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined
  if (typeof raw === 'boolean') return raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed === '') return undefined
    const lower = trimmed.toLowerCase()
    if (lower === 'true') return true
    if (lower === 'false') return false
    const num = Number(trimmed)
    return Number.isFinite(num) ? num : trimmed
  }
  return undefined
}

export function valueType(value: TagValue): 'number' | 'boolean' | 'string' {
  return typeof value === 'boolean' ? 'boolean' : typeof value === 'string' ? 'string' : 'number'
}

/** Does an MQTT topic match a filter with `+` (one level) and `#` (rest) wildcards? */
export function topicMatches(filter: string, topic: string): boolean {
  const f = filter.split('/')
  const t = topic.split('/')
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true
    if (i >= t.length) return false
    if (f[i] !== '+' && f[i] !== t[i]) return false
  }
  return f.length === t.length
}

export function topicToTag(topic: string): string {
  return topic
    .split('/')
    .filter(Boolean)
    .join('.')
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
}
