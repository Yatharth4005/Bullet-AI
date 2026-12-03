import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import CodeMirror from '@uiw/react-codemirror'
import { Save } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { errorText, useStore } from '../store.ts'
import { useUi } from '../ui.ts'

function language(path: string) {
  if (/\.(tsx|jsx)$/.test(path)) return [javascript({ jsx: true, typescript: true })]
  if (/\.(ts|js|mjs)$/.test(path)) return [javascript({ typescript: true })]
  if (/\.css$/.test(path)) return [css()]
  if (/\.html$/.test(path)) return [html()]
  if (/\.json$/.test(path)) return [json()]
  return []
}

export function CodePane() {
  const id = useStore((s) => s.project!.manifest.id)
  const filesVersion = useStore((s) => s.filesVersion)
  const busy = useStore((s) => s.busy)
  const current = useUi((s) => s.openFile)
  const setCurrent = useUi((s) => s.setOpenFile)
  const [doc, setDoc] = useState({ saved: '', text: '', loaded: false })
  const [error, setError] = useState<string | null>(null)
  const { text } = doc
  const dirty = doc.loaded && doc.text !== doc.saved

  useEffect(() => {
    let cancelled = false
    void window.bullet.files.list(id).then((list) => {
      if (cancelled) return
      const visible = list.filter((f) => f.path !== 'bullet.json')
      const c = useUi.getState().openFile
      if (!c || !visible.some((f) => f.path === c)) {
        setCurrent(visible.find((f) => f.path === 'src/App.tsx')?.path ?? visible[0]?.path ?? null)
      }
    })
    return () => {
      cancelled = true
    }
  }, [id, filesVersion, setCurrent])

  // Reload the open file when it is picked, or when the agent rewrites it (unless there are unsaved edits).
  useEffect(() => {
    if (!current) return
    let cancelled = false
    void window.bullet.files
      .read(id, current)
      .then((content) => {
        if (cancelled) return
        setError(null)
        setDoc((d) => (!d.loaded || d.text === d.saved ? { saved: content, text: content, loaded: true } : { ...d, saved: content }))
      })
      .catch((err: unknown) => !cancelled && setError(errorText(err)))
    return () => {
      cancelled = true
    }
  }, [id, current, filesVersion])

  // A different file was picked in the Explorer: start from a clean buffer.
  useEffect(() => setDoc({ saved: '', text: '', loaded: false }), [current])

  const save = useCallback(async () => {
    if (!current || !dirty) return
    try {
      await window.bullet.files.write(id, current, text)
      setDoc((d) => ({ ...d, saved: text }))
      setError(null)
    } catch (err) {
      setError(errorText(err))
    }
  }, [id, current, text, dirty])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [save])

  const extensions = useMemo(() => (current ? language(current) : []), [current])

  return (
    <div className="code">
      <div className="editor">
        <div className="stage-bar">
          <span className="address">
            {current ? current.split('/').join('  ›  ') : 'No file selected'}
            {dirty ? '   (unsaved)' : ''}
          </span>
          {error && <span style={{ color: 'var(--danger)', fontSize: 12 }}>{error}</span>}
          {busy && <span className="hint">Bullet is editing files…</span>}
          <button className="btn btn-sm" disabled={!dirty} onClick={() => void save()} title="Save (Ctrl+S)">
            <Save size={13} />
            Save
          </button>
        </div>
        {current && doc.loaded && (
          <CodeMirror
            key={current}
            value={text}
            height="100%"
            className="min-h-0 flex-1 overflow-hidden"
            theme="dark"
            extensions={extensions}
            onChange={(value) => setDoc((d) => ({ ...d, text: value }))}
            basicSetup={{ foldGutter: false, autocompletion: false }}
          />
        )}
      </div>
    </div>
  )
}
