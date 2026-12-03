import { app, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { DEFAULT_PROVIDER, PROVIDERS, providerInfo, type ProviderId, type Settings } from '../shared/types.ts'
import { workspaceRoot } from './paths.ts'

interface Stored {
  provider?: ProviderId
  /** Chosen model per provider. */
  models?: Partial<Record<ProviderId, string>>
  /** API keys per provider, encrypted with the OS keychain (DPAPI on Windows), base64. */
  apiKeys?: Partial<Record<ProviderId, string>>
}

/**
 * Keys compiled in at build time from apps/desktop/.env.local, so an installed
 * app works with no setup. A key the user saves in Settings takes priority.
 */
const BUILTIN_KEYS: Record<ProviderId, string | undefined> = {
  gemini: import.meta.env.MAIN_VITE_BUILTIN_KEY_GEMINI,
  groq: import.meta.env.MAIN_VITE_BUILTIN_KEY_GROQ,
  openrouter: import.meta.env.MAIN_VITE_BUILTIN_KEY_OPENROUTER,
  xai: import.meta.env.MAIN_VITE_BUILTIN_KEY_XAI,
}

function builtinKey(provider: ProviderId): string | null {
  return BUILTIN_KEYS[provider]?.trim() || null
}

let cache: Stored | null = null

function file(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

async function load(): Promise<Stored> {
  if (cache) return cache
  try {
    const raw = JSON.parse(await fs.readFile(file(), 'utf8')) as Stored & { apiKey?: string; model?: string }
    // Drop fields from the Claude-only version: that key and model do not work with any current provider.
    const { apiKey: _key, model: _model, ...rest } = raw
    cache = rest
  } catch {
    cache = {}
  }
  return cache
}

async function persist(next: Stored): Promise<void> {
  cache = next
  await fs.mkdir(path.dirname(file()), { recursive: true })
  await fs.writeFile(file(), JSON.stringify(next, null, 2), 'utf8')
}

export async function currentProvider(): Promise<ProviderId> {
  const stored = await load()
  return PROVIDERS.some((p) => p.id === stored.provider) ? stored.provider! : DEFAULT_PROVIDER
}

/** The key for the current provider: the user's saved one, else an environment variable, else the built-in one. */
export async function resolveApiKey(): Promise<{ key: string; source: 'saved' | 'environment' | 'builtin' } | null> {
  const provider = await currentProvider()
  const saved = await savedApiKey(provider)
  if (saved) return { key: saved, source: 'saved' }
  for (const name of providerInfo(provider).envVars) {
    const value = process.env[name]?.trim()
    if (value) return { key: value, source: 'environment' }
  }
  const builtin = builtinKey(provider)
  if (builtin) return { key: builtin, source: 'builtin' }
  return null
}

async function savedApiKey(provider: ProviderId): Promise<string | null> {
  const encrypted = (await load()).apiKeys?.[provider]
  if (!encrypted || !safeStorage.isEncryptionAvailable()) return null
  try {
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64'))
  } catch {
    return null
  }
}

/**
 * Model ids earlier versions of this app offered that the provider has since
 * retired. A saved choice of one of these is moved to its replacement, so nobody
 * has to open Settings to get the builder working again.
 */
const RETIRED_MODELS: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-flash-latest',
  'gemini-2.5-flash-lite': 'gemini-flash-lite-latest',
  'gemini-2.5-pro': 'gemini-pro-latest',
}

export async function currentModel(): Promise<string> {
  const provider = await currentProvider()
  const chosen = (await load()).models?.[provider]
  if (!chosen) return providerInfo(provider).defaultModel
  return RETIRED_MODELS[chosen] ?? chosen
}

export async function getSettings(): Promise<Settings> {
  return {
    provider: await currentProvider(),
    model: await currentModel(),
    keySource: (await resolveApiKey())?.source ?? 'none',
    hasBuiltinKey: Boolean(builtinKey(await currentProvider())),
    workspaceDir: workspaceRoot(),
    version: app.getVersion(),
  }
}

export async function setApiKey(key: string | null): Promise<Settings> {
  const stored = await load()
  const provider = await currentProvider()
  const apiKeys = { ...stored.apiKeys }
  const trimmed = key?.trim()
  if (!trimmed) {
    delete apiKeys[provider]
  } else {
    if (!safeStorage.isEncryptionAvailable()) {
      const envVar = providerInfo(provider).envVars[0]
      throw new Error(`This computer cannot store the key securely. Set the ${envVar} environment variable instead.`)
    }
    apiKeys[provider] = safeStorage.encryptString(trimmed).toString('base64')
  }
  await persist({ ...stored, apiKeys })
  return getSettings()
}

export async function setProvider(provider: ProviderId): Promise<Settings> {
  if (!PROVIDERS.some((p) => p.id === provider)) throw new Error(`Unknown provider: ${provider}`)
  await persist({ ...(await load()), provider })
  return getSettings()
}

export async function setModel(model: string): Promise<Settings> {
  const trimmed = model.trim()
  if (!trimmed) throw new Error('Enter a model name.')
  const stored = await load()
  const provider = await currentProvider()
  await persist({ ...stored, models: { ...stored.models, [provider]: trimmed } })
  return getSettings()
}
