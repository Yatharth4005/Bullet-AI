import { Check, Copy, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { errorText, useStore } from '../store.ts'
import { Dialog } from './Dialog.tsx'

function UrlRow({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="url-row">
      <span>{url}</span>
      <button
        className="btn btn-sm"
        onClick={() => {
          void navigator.clipboard.writeText(url).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
      <button className="btn btn-sm btn-icon" aria-label="Open in browser" title="Open in browser" onClick={() => void window.bullet.shell.openExternal(url)}>
        <ExternalLink size={13} />
      </button>
    </div>
  )
}

export function PublishDialog() {
  const open = useStore((s) => s.publishOpen)
  const project = useStore((s) => s.project)
  const close = useStore((s) => s.openPublish)
  const setPublish = useStore((s) => s.setPublish)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!project) return null
  const id = project.manifest.id
  const info = project.publish

  const start = async () => {
    setWorking(true)
    setError(null)
    try {
      setPublish(await window.bullet.publish.start(id))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setWorking(false)
    }
  }
  const stop = async () => {
    setWorking(true)
    try {
      await window.bullet.publish.stop(id)
      setPublish(null)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setWorking(false)
    }
  }

  const lan = info?.urls.filter((u) => !u.includes('localhost')) ?? []

  return (
    <Dialog open={open} title="Publish to your network" onClose={() => close(false)}>
      {info ? (
        <>
          <p>
            <strong style={{ color: 'var(--ink)' }}>{project.manifest.name}</strong> is live. Open one of these addresses on any screen
            connected to the same network, such as a control-room display, a tablet or another PC.
          </p>
          {lan.length ? lan.map((u) => <UrlRow key={u} url={u} />) : <p>This computer has no network connection, so only the local address works for now.</p>}
          <UrlRow url={`http://localhost:${info.port}/`} />
          <p className="hint">
            Screens stay live while Bullet AI is running on this computer. Windows may ask once to allow network access. Published
            pages show the version from {new Date(info.builtAt).toLocaleTimeString()}. Publish again after changes.
          </p>
          {error && (
            <p role="alert" style={{ color: 'var(--danger)' }}>
              {error}
            </p>
          )}
          <div className="form-actions">
            <button className="btn btn-danger" disabled={working} onClick={() => void stop()}>
              Stop sharing
            </button>
            <button className="btn btn-primary" disabled={working} onClick={() => void start()}>
              {working ? 'Publishing…' : 'Publish latest changes'}
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Publishing builds this project and serves it from this computer, so other screens on your plant network can open it in a
            browser. Live data keeps flowing through Bullet AI; nothing is uploaded to the internet.
          </p>
          {error && (
            <p role="alert" style={{ color: 'var(--danger)' }}>
              {error}
            </p>
          )}
          <div className="form-actions">
            <button className="btn" onClick={() => close(false)}>
              Not now
            </button>
            <button className="btn btn-primary" disabled={working} onClick={() => void start()}>
              {working ? 'Building…' : 'Publish'}
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
