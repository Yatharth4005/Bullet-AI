import { useEffect, useState } from 'react'
import { PROVIDERS, providerInfo, type ProviderId, type Settings } from '../../../shared/types.ts'
import { errorText, useStore } from '../store.ts'
import { Dialog } from './Dialog.tsx'

const CUSTOM = '__custom__'

function keyStatus(settings: Settings): string {
  const info = providerInfo(settings.provider)
  switch (settings.keySource) {
    case 'builtin':
      return `Ready to use. Bullet AI comes with a ${info.name} key, so there is nothing to set up.`
    case 'saved':
      return `Using your own ${info.name} key, saved on this computer and encrypted by Windows.`
    case 'environment':
      return `Using the key from the ${info.envVars.join(' / ')} environment variable.`
    default:
      return `No ${info.name} key yet. The AI builder needs one to work.`
  }
}

export function SettingsDialog() {
  const open = useStore((s) => s.settingsOpen)
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const close = useStore((s) => s.openSettings)
  const [key, setKey] = useState('')
  const [model, setModel] = useState('')
  const [custom, setCustom] = useState(false)
  const [available, setAvailable] = useState<string[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setKey('')
      setError(null)
    }
  }, [open])

  // Keep the model field in step with the saved value (it changes with the provider).
  useEffect(() => {
    const current = settings?.model ?? ''
    setModel(current)
    setCustom(Boolean(settings) && !providerInfo(settings!.provider).models.some((m) => m.id === current))
  }, [settings?.model, settings?.provider])

  useEffect(() => {
    setAvailable(null)
  }, [settings?.provider])

  if (!settings) return null
  const info = providerInfo(settings.provider)

  const run = async (action: () => Promise<Settings>) => {
    setSaving(true)
    setError(null)
    try {
      setSettings(await action())
      setKey('')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const loadModels = async () => {
    setSaving(true)
    setError(null)
    try {
      setAvailable(await window.bullet.settings.listModels())
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  const suggestions = [...new Set([...info.models.map((m) => m.id), ...(available ?? [])])]
  const preset = info.models.find((m) => m.id === settings.model)

  return (
    <Dialog open={open} title="Settings" onClose={() => close(false)}>
      <label className="field">
        <span>AI provider</span>
        <select
          className="select"
          value={settings.provider}
          disabled={saving}
          onChange={(e) => void run(() => window.bullet.settings.setProvider(e.target.value as ProviderId))}
        >
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="hint">{info.note}</span>
      </label>

      <div className="field">
        <span>Model</span>
        <select
          className="select"
          aria-label="Model"
          value={custom ? CUSTOM : settings.model}
          disabled={saving}
          onChange={(e) => {
            if (e.target.value === CUSTOM) {
              setCustom(true)
              return
            }
            setCustom(false)
            void run(() => window.bullet.settings.setModel(e.target.value))
          }}
        >
          {info.models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id}
            </option>
          ))}
          <option value={CUSTOM}>Another model…</option>
        </select>
        {!custom && preset && <span className="hint">{preset.note}</span>}
        {custom && (
          <>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input mono"
                aria-label="Model id"
                list="model-suggestions"
                spellCheck={false}
                placeholder="Model id"
                value={model}
                disabled={saving}
                onChange={(e) => setModel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && model.trim() && model.trim() !== settings.model) {
                    void run(() => window.bullet.settings.setModel(model))
                  }
                }}
              />
              <datalist id="model-suggestions">
                {suggestions.map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
              <button
                className="btn btn-primary"
                disabled={!model.trim() || model.trim() === settings.model || saving}
                onClick={() => void run(() => window.bullet.settings.setModel(model))}
              >
                Use
              </button>
              <button className="btn" disabled={settings.keySource === 'none' || saving} onClick={() => void loadModels()}>
                List models
              </button>
            </div>
            <span className="hint">
              In use: <span className="mono">{settings.model}</span>. Any model this provider serves works, as long as it supports tool
              (function) calling.
              {available && ` ${available.length} models are available. Pick one from the field's suggestions.`}
            </span>
          </>
        )}
      </div>

      <div className="field">
        <span>{settings.hasBuiltinKey ? `Your own ${info.name} API key (optional)` : `${info.name} API key`}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="input mono"
            aria-label={`${info.name} API key`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={settings.keySource === 'saved' ? 'Enter a new key to replace yours' : info.keyPlaceholder}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button className="btn btn-primary" disabled={!key.trim() || saving} onClick={() => void run(() => window.bullet.settings.setApiKey(key))}>
            Save
          </button>
        </div>
        <span className="hint">
          {keyStatus(settings)}{' '}
          {settings.keySource === 'saved' && (
            <button
              className="btn btn-ghost btn-sm"
              disabled={saving}
              title={settings.hasBuiltinKey ? 'Bullet AI goes back to its built-in key' : undefined}
              onClick={() => void run(() => window.bullet.settings.setApiKey(null))}
            >
              Remove my key
            </button>
          )}
        </span>
        {settings.keySource === 'builtin' && (
          <span className="hint">
            The built-in key is shared by everyone using Bullet AI, so it can reach its limit at busy times. Add your own key here to
            use your own quota instead.
          </span>
        )}
        <span className="hint">
          Get a key at{' '}
          <a
            href={info.keyUrl}
            style={{ color: 'var(--brass)' }}
            onClick={(e) => {
              e.preventDefault()
              void window.bullet.shell.openExternal(info.keyUrl)
            }}
          >
            {new URL(info.keyUrl).host}
          </a>
          . It is stored only on this computer and sent only to {info.name}.
        </span>
      </div>

      {error && (
        <p role="alert" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}

      <div className="kv">
        <span>Projects folder</span>
        <span>{settings.workspaceDir}</span>
        <span>Version</span>
        <span>{settings.version}</span>
      </div>
    </Dialog>
  )
}
