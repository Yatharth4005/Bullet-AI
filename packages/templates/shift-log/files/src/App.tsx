import { Check, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'

type Priority = 'Routine' | 'Follow up' | 'Urgent'
type Filter = 'Open' | 'Resolved' | 'All'

interface Entry {
  id: string
  text: string
  equipment: string
  priority: Priority
  author: string
  createdAt: string
  resolvedAt?: string
}

const PRIORITIES: Priority[] = ['Routine', 'Follow up', 'Urgent']
const FILTERS: Filter[] = ['Open', 'Resolved', 'All']
const STORAGE_KEY = 'shift-log-entries'

/** Entries are kept in this browser. Ask Bullet to connect a shared store when several stations need the same log. */
function loadEntries(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as Entry[]
  } catch {
    return []
  }
}

function when(iso: string): string {
  const d = new Date(iso)
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
}

const field = 'h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-series-1'

export default function App() {
  const [entries, setEntries] = useState<Entry[]>(loadEntries)
  const [filter, setFilter] = useState<Filter>('Open')
  const [text, setText] = useState('')
  const [equipment, setEquipment] = useState('')
  const [author, setAuthor] = useState(() => localStorage.getItem('shift-log-author') ?? '')
  const [priority, setPriority] = useState<Priority>('Routine')

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  }, [entries])

  const openCount = entries.filter((e) => !e.resolvedAt).length
  const visible = useMemo(
    () =>
      entries
        .filter((e) => (filter === 'All' ? true : filter === 'Open' ? !e.resolvedAt : Boolean(e.resolvedAt)))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [entries, filter],
  )

  const add = (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim()) return
    localStorage.setItem('shift-log-author', author.trim())
    setEntries((list) => [
      ...list,
      {
        id: crypto.randomUUID(),
        text: text.trim(),
        equipment: equipment.trim(),
        priority,
        author: author.trim(),
        createdAt: new Date().toISOString(),
      },
    ])
    setText('')
    setEquipment('')
    setPriority('Routine')
    setFilter('Open')
  }

  const toggle = (id: string) =>
    setEntries((list) =>
      list.map((e) => (e.id === id ? { ...e, resolvedAt: e.resolvedAt ? undefined : new Date().toISOString() } : e)),
    )
  const remove = (id: string) => setEntries((list) => list.filter((e) => e.id !== id))

  return (
    <main className="min-h-screen bg-page text-ink">
      <div className="mx-auto max-w-3xl px-5 py-8">
        <header className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Shift handover log</h1>
            <p className="mt-1 text-sm text-ink-2">
              {openCount === 0 ? 'Nothing open for the next shift.' : `${openCount} open item${openCount === 1 ? '' : 's'} for the next shift.`}
            </p>
          </div>
        </header>

        <form onSubmit={add} className="rounded-xl border border-line bg-surface p-4">
          <label className="block text-sm font-medium" htmlFor="note">
            New note
          </label>
          <textarea
            id="note"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="What happened, and what does the next shift need to do?"
            className="mt-2 w-full resize-y rounded-lg border border-line bg-surface p-3 text-sm outline-none focus:border-series-1"
          />
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input className={field} value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder="Equipment, e.g. Filler 2" aria-label="Equipment" />
            <input className={field} value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Your name" aria-label="Your name" />
            <select className={field} value={priority} onChange={(e) => setPriority(e.target.value as Priority)} aria-label="Priority">
              {PRIORITIES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={!text.trim()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-medium text-page disabled:opacity-40"
            >
              <Plus size={16} />
              Add to log
            </button>
          </div>
        </form>

        <div className="mt-8 flex items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-line bg-surface p-1" role="tablist" aria-label="Show">
            {FILTERS.map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={`h-8 rounded-md px-3 text-sm ${filter === f ? 'bg-ink text-page' : 'text-ink-2 hover:text-ink'}`}
              >
                {f}
              </button>
            ))}
          </div>
          <span className="text-sm text-ink-2">
            {visible.length} {visible.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {visible.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-2">
            {entries.length === 0
              ? 'The log is empty. Add the first note above.'
              : filter === 'Open'
                ? 'No open items. Everything has been resolved.'
                : 'No entries here yet.'}
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {visible.map((e) => (
              <li key={e.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-4">
                  <p className={`whitespace-pre-wrap text-sm ${e.resolvedAt ? 'text-ink-2 line-through' : ''}`}>{e.text}</p>
                  <div className="flex flex-none gap-1">
                    <button
                      onClick={() => toggle(e.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-xs hover:bg-page"
                    >
                      {e.resolvedAt ? <RotateCcw size={13} /> : <Check size={13} />}
                      {e.resolvedAt ? 'Reopen' : 'Resolve'}
                    </button>
                    <button
                      onClick={() => remove(e.id)}
                      aria-label="Delete entry"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line text-ink-2 hover:bg-page hover:text-ink"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
                  {e.priority !== 'Routine' && (
                    <span className="rounded border border-line px-1.5 py-0.5 font-medium text-ink">{e.priority}</span>
                  )}
                  {e.equipment && <span>{e.equipment}</span>}
                  <span>
                    {e.author || 'Unsigned'} · {when(e.createdAt)}
                  </span>
                  {e.resolvedAt && <span>Resolved {when(e.resolvedAt)}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
