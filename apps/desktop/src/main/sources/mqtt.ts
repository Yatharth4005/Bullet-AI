import mqtt from 'mqtt'
import type { MqttSource } from '../../shared/types.ts'
import type { RunningSource, SourceContext } from '../hub.ts'
import { readPath, topicMatches, topicToTag, toTagValue, valueType } from './util.ts'

/** Cap on tags auto-created from one wildcard subscription, so a busy broker cannot flood the hub. */
const MAX_DISCOVERED = 500

/**
 * Subscribes to the configured topic filters and turns messages into tags.
 * - Scalar payloads (`42.5`, `true`, `"RUN"`) map to one tag per topic.
 * - JSON payloads use `jsonPath` when given; otherwise every scalar field becomes
 *   `<tag>.<field>`.
 */
export function startMqttSource(config: MqttSource, ctx: SourceContext): RunningSource {
  const defined = new Set<string>()
  const client = mqtt.connect(config.url, {
    username: config.username || undefined,
    password: config.password || undefined,
    reconnectPeriod: 5000,
    connectTimeout: 10_000,
  })

  const emit = (name: string, raw: unknown, unit?: string, description?: string) => {
    const value = toTagValue(raw)
    if (value === undefined) return
    if (!defined.has(name)) {
      if (defined.size >= MAX_DISCOVERED) return
      defined.add(name)
      ctx.define({ name, unit, description, type: valueType(value) })
    }
    ctx.publish(name, value)
  }

  client.on('connect', () => {
    const filters = [...new Set(config.topics.map((t) => t.topic).filter(Boolean))]
    if (!filters.length) return ctx.status('error', 'No topics configured')
    client.subscribe(filters, (err) => {
      if (err) ctx.status('error', `Subscribe failed: ${err.message}`)
      else ctx.status('running', `Connected · ${filters.length} topic filter${filters.length === 1 ? '' : 's'}`)
    })
  })
  client.on('reconnect', () => ctx.status('connecting', 'Reconnecting…'))
  client.on('error', (err) => ctx.status('error', err.message))
  client.on('close', () => ctx.status('error', 'Disconnected from broker'))

  client.on('message', (topic, payload) => {
    const text = payload.toString('utf8')
    let parsed: unknown = text
    try {
      parsed = JSON.parse(text)
    } catch {
      // not JSON — treat as a plain scalar string
    }
    for (const map of config.topics) {
      if (!topicMatches(map.topic, topic)) continue
      const wildcard = /[+#]/.test(map.topic)
      const base = map.tag && !wildcard ? map.tag : map.tag ? `${map.tag}.${topicToTag(topic)}` : topicToTag(topic)
      if (map.jsonPath) {
        emit(base, readPath(parsed, map.jsonPath), map.unit, map.description)
      } else if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, raw] of Object.entries(parsed)) emit(`${base}.${key}`, raw)
      } else {
        emit(base, parsed, map.unit, map.description)
      }
    }
  })

  return { stop: () => void client.end(true) }
}
