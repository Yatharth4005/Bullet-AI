import { Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type {
  DataSnapshot,
  HttpSource,
  LiveTag,
  MqttSource,
  SourceConfig,
  SourceStatus,
} from '../../../shared/types.ts'
import { errorText, useStore } from '../store.ts'

const TYPE_LABEL = { simulator: 'Simulator', mqtt: 'MQTT broker', http: 'HTTP endpoint' } as const
const STATE_LABEL = { running: 'Running', connecting: 'Connecting', error: 'Problem', stopped: 'Stopped' } as const

function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`
}

function formatValue(tag: LiveTag): string {
  const v = tag.sample?.v
  if (v === undefined || v === null) return '—'
  if (typeof v === 'number') return v.toLocaleString('en-US', { maximumFractionDigits: 3 })
  return String(v)
}

function describe(source: SourceConfig): string {
  if (source.type === 'simulator') return `${source.tags.length} simulated tag${source.tags.length === 1 ? '' : 's'}`
  if (source.type === 'mqtt') return source.url
  return `${source.url} · every ${Math.round(source.intervalMs / 1000)}s`
}

function MqttForm({ initial, onSave, onCancel }: { initial: MqttSource; onSave(s: MqttSource): void; onCancel(): void }) {
  const [s, setS] = useState(initial)
  const topics = s.topics.length ? s.topics : [{ topic: '' }]
  const setTopic = (i: number, patch: Partial<MqttSource['topics'][number]>) =>
    setS({ ...s, topics: topics.map((t, j) => (j === i ? { ...t, ...patch } : t)) })
  const valid = /^(mqtts?|wss?):\/\/.+/.test(s.url.trim()) && topics.some((t) => t.topic.trim())
  return (
    <div className="form">
      <h3>MQTT broker</h3>
      <label className="field">
        <span>Name</span>
        <input className="input" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} />
      </label>
      <label className="field">
        <span>Broker address</span>
        <input className="input mono" placeholder="mqtt://192.168.1.50:1883" value={s.url} onChange={(e) => setS({ ...s, url: e.target.value })} />
      </label>
      <div className="form-grid">
        <label className="field">
          <span>Username (optional)</span>
          <input className="input" autoComplete="off" value={s.username ?? ''} onChange={(e) => setS({ ...s, username: e.target.value })} />
        </label>
        <label className="field">
          <span>Password (optional)</span>
          <input className="input" type="password" autoComplete="off" value={s.password ?? ''} onChange={(e) => setS({ ...s, password: e.target.value })} />
        </label>
      </div>
      <div className="field">
        <span>Topics: one tag per topic, or # to pick up everything under a path</span>
        {topics.map((t, i) => (
          <div key={i} className="map-row">
            <input className="input" aria-label="Topic" placeholder="plant/line1/#" value={t.topic} onChange={(e) => setTopic(i, { topic: e.target.value })} />
            <input className="input" aria-label="JSON field (optional)" placeholder="JSON field (optional)" value={t.jsonPath ?? ''} onChange={(e) => setTopic(i, { jsonPath: e.target.value || undefined })} />
            <button className="btn btn-ghost btn-sm btn-icon" aria-label="Remove topic" onClick={() => setS({ ...s, topics: topics.filter((_, j) => j !== i) })}>
              <X size={13} />
            </button>
          </div>
        ))}
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setS({ ...s, topics: [...topics, { topic: '' }] })}>
          <Plus size={13} />
          Add topic
        </button>
      </div>
      <span className="hint">Tag names follow the topic: plant/line1/temp becomes plant.line1.temp. JSON payloads get one tag per field.</span>
      <div className="form-actions">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={!valid}
          onClick={() => onSave({ ...s, url: s.url.trim(), name: s.name.trim() || 'MQTT broker', topics: topics.filter((t) => t.topic.trim()).map((t) => ({ ...t, topic: t.topic.trim() })) })}
        >
          Connect
        </button>
      </div>
    </div>
  )
}

function HttpForm({ initial, onSave, onCancel }: { initial: HttpSource; onSave(s: HttpSource): void; onCancel(): void }) {
  const [s, setS] = useState(initial)
  const tags = s.tags.length ? s.tags : [{ tag: '', jsonPath: '' }]
  const setTag = (i: number, patch: Partial<HttpSource['tags'][number]>) =>
    setS({ ...s, tags: tags.map((t, j) => (j === i ? { ...t, ...patch } : t)) })
  const complete = tags.filter((t) => t.tag.trim() && t.jsonPath.trim())
  const valid = /^https?:\/\/.+/.test(s.url.trim()) && complete.length > 0
  return (
    <div className="form">
      <h3>HTTP endpoint</h3>
      <label className="field">
        <span>Name</span>
        <input className="input" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} />
      </label>
      <div className="form-grid" style={{ gridTemplateColumns: '2fr 1fr' }}>
        <label className="field">
          <span>URL returning JSON</span>
          <input className="input mono" placeholder="http://192.168.1.60/api/status" value={s.url} onChange={(e) => setS({ ...s, url: e.target.value })} />
        </label>
        <label className="field">
          <span>Every (seconds)</span>
          <input className="input" type="number" min={1} value={Math.round(s.intervalMs / 1000)} onChange={(e) => setS({ ...s, intervalMs: Math.max(1, Number(e.target.value) || 5) * 1000 })} />
        </label>
      </div>
      <div className="field">
        <span>Tags: a name, where the value sits in the response, and its unit</span>
        {tags.map((t, i) => (
          <div key={i} className="map-row three">
            <input className="input" aria-label="Tag name" placeholder="chiller1.load" value={t.tag} onChange={(e) => setTag(i, { tag: e.target.value })} />
            <input className="input" aria-label="JSON field" placeholder="data.load_pct" value={t.jsonPath} onChange={(e) => setTag(i, { jsonPath: e.target.value })} />
            <input className="input" aria-label="Unit" placeholder="%" value={t.unit ?? ''} onChange={(e) => setTag(i, { unit: e.target.value || undefined })} />
            <button className="btn btn-ghost btn-sm btn-icon" aria-label="Remove tag" onClick={() => setS({ ...s, tags: tags.filter((_, j) => j !== i) })}>
              <X size={13} />
            </button>
          </div>
        ))}
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setS({ ...s, tags: [...tags, { tag: '', jsonPath: '' }] })}>
          <Plus size={13} />
          Add tag
        </button>
      </div>
      <div className="form-actions">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={!valid}
          onClick={() => onSave({ ...s, url: s.url.trim(), name: s.name.trim() || 'HTTP endpoint', tags: complete.map((t) => ({ ...t, tag: t.tag.trim(), jsonPath: t.jsonPath.trim() })) })}
        >
          Connect
        </button>
      </div>
    </div>
  )
}

export function DataPane() {
  const id = useStore((s) => s.project!.manifest.id)
  const [snapshot, setSnapshot] = useState<DataSnapshot | null>(null)
  const [editing, setEditing] = useState<SourceConfig | null>(null)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = () =>
      window.bullet.data
        .snapshot(id)
        .then((s) => !cancelled && setSnapshot(s))
        .catch((err: unknown) => !cancelled && setError(errorText(err)))
    void load()
    const timer = setInterval(() => void load(), 1000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [id])

  const act = async (action: () => Promise<void>) => {
    try {
      setError(null)
      await action()
      setSnapshot(await window.bullet.data.snapshot(id))
    } catch (err) {
      setError(errorText(err))
    }
  }

  const statusOf = (sourceId: string): SourceStatus | undefined => snapshot?.statuses.find((s) => s.id === sourceId)
  const sourceName = (sourceId: string) => snapshot?.sources.find((s) => s.id === sourceId)?.name ?? sourceId
  const needle = filter.trim().toLowerCase()
  const tags = (snapshot?.tags ?? []).filter((t) => !needle || t.name.toLowerCase().includes(needle) || t.description?.toLowerCase().includes(needle))

  return (
    <div className="data">
      <section className="data-col" aria-label="Data sources">
        <div className="data-head">
          <h2>Data sources</h2>
        </div>
        {error && (
          <p role="alert" style={{ color: 'var(--danger)', marginBottom: 10 }}>
            {error}
          </p>
        )}
        {snapshot?.sources.length === 0 && !editing && (
          <div className="empty">No data yet. Connect a source below, or ask Bullet in the chat to simulate the signals you need.</div>
        )}
        {snapshot?.sources.map((source) => {
          const status = statusOf(source.id)
          const state = source.enabled ? (status?.state ?? 'connecting') : 'stopped'
          return (
            <div key={source.id} className="source">
              <div className="source-top">
                <strong>{source.name}</strong>
                <span className="state" data-state={state}>
                  <i />
                  {STATE_LABEL[state]}
                </span>
              </div>
              <div className="source-meta">
                {TYPE_LABEL[source.type]} · {describe(source)}
                {status?.message && source.enabled ? ` · ${status.message}` : ''}
              </div>
              <div className="add-row" style={{ marginTop: 10 }}>
                <button className="btn btn-sm" onClick={() => void act(() => window.bullet.data.saveSource(id, { ...source, enabled: !source.enabled }))}>
                  {source.enabled ? 'Pause' : 'Resume'}
                </button>
                {source.type !== 'simulator' && (
                  <button className="btn btn-sm" onClick={() => setEditing(source)}>
                    Edit
                  </button>
                )}
                <button className="btn btn-sm btn-danger" onClick={() => void act(() => window.bullet.data.removeSource(id, source.id))}>
                  <Trash2 size={12} />
                  Remove
                </button>
              </div>
            </div>
          )
        })}

        {editing?.type === 'mqtt' && (
          <MqttForm
            key={editing.id}
            initial={editing}
            onCancel={() => setEditing(null)}
            onSave={(s) => {
              setEditing(null)
              void act(() => window.bullet.data.saveSource(id, s))
            }}
          />
        )}
        {editing?.type === 'http' && (
          <HttpForm
            key={editing.id}
            initial={editing}
            onCancel={() => setEditing(null)}
            onSave={(s) => {
              setEditing(null)
              void act(() => window.bullet.data.saveSource(id, s))
            }}
          />
        )}

        {!editing && (
          <div className="add-row">
            <button className="btn" onClick={() => setEditing({ id: newId('mqtt'), type: 'mqtt', name: 'MQTT broker', enabled: true, url: '', topics: [] })}>
              <Plus size={14} />
              MQTT broker
            </button>
            <button className="btn" onClick={() => setEditing({ id: newId('http'), type: 'http', name: 'HTTP endpoint', enabled: true, url: '', intervalMs: 5000, tags: [] })}>
              <Plus size={14} />
              HTTP endpoint
            </button>
          </div>
        )}
        <p className="hint" style={{ marginTop: 16 }}>
          Bullet only reads from your systems. It never writes values or setpoints back. Simulated signals are added by asking in the chat.
        </p>
      </section>

      <section className="data-col" aria-label="Live tags">
        <div className="data-head">
          <h2>
            Live tags <span className="hint">{snapshot ? `· ${snapshot.tags.length}` : ''}</span>
          </h2>
          <input className="input" style={{ width: 220 }} type="search" placeholder="Filter tags" aria-label="Filter tags" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {tags.length === 0 ? (
          <div className="empty">{snapshot?.tags.length ? 'No tags match that filter.' : 'Tags appear here as soon as a source is running.'}</div>
        ) : (
          <table className="tag-table">
            <thead>
              <tr>
                <th>Tag</th>
                <th className="value">Value</th>
              </tr>
            </thead>
            <tbody>
              {tags.map((t) => {
                const quality = t.sample ? t.sample.q : 'waiting'
                return (
                  <tr key={t.name}>
                    <td className="name">
                      {t.name}
                      {t.description && <small>{t.description}</small>}
                    </td>
                    <td className="value">
                      {formatValue(t)}
                      {t.unit && <span className="unit">{t.unit}</span>}
                      <small>
                        {sourceName(t.source)}
                        {quality !== 'good' && <b> · {quality}</b>}
                      </small>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
