import type { TagMeta, TagSample } from '@bullet/plant/protocol'

// ---------- Data sources ----------

export type SimSignal =
  /** Smooth oscillation between min and max. `noise` is a fraction of the range (0–1). */
  | { kind: 'sine'; min: number; max: number; periodSec: number; noise?: number }
  /** Random walk that drifts within min–max. `step` is the largest change per second. */
  | { kind: 'walk'; min: number; max: number; step: number }
  /** Ever-increasing total (production count, energy meter). Wraps to 0 at `resetAt`. */
  | { kind: 'counter'; ratePerSec: number; resetAt?: number; jitter?: number }
  /** Boolean that is true for `onSec`, then false for `offSec`, repeating. */
  | { kind: 'toggle'; onSec: number; offSec: number }
  /** Discrete state that holds each value for about `dwellSec`. `weights` bias the choice. */
  | { kind: 'states'; values: (string | number)[]; dwellSec: number; weights?: number[] }
  | { kind: 'constant'; value: number | boolean | string }

export interface SimTag {
  name: string
  description?: string
  unit?: string
  min?: number
  max?: number
  signal: SimSignal
}

interface SourceBase {
  id: string
  name: string
  enabled: boolean
}

export interface SimulatorSource extends SourceBase {
  type: 'simulator'
  intervalMs: number
  tags: SimTag[]
}

export interface MqttTopicMap {
  /** MQTT topic filter; `+` and `#` wildcards allowed. */
  topic: string
  /** Tag name to publish as. Defaults to the topic with `/` replaced by `.`. */
  tag?: string
  /** Dot path into a JSON payload, e.g. `data.temperature`. */
  jsonPath?: string
  unit?: string
  description?: string
}

export interface MqttSource extends SourceBase {
  type: 'mqtt'
  url: string
  username?: string
  password?: string
  topics: MqttTopicMap[]
}

export interface HttpTagMap {
  tag: string
  jsonPath: string
  unit?: string
  description?: string
}

export interface HttpSource extends SourceBase {
  type: 'http'
  url: string
  intervalMs: number
  headers?: Record<string, string>
  tags: HttpTagMap[]
}

export type SourceConfig = SimulatorSource | MqttSource | HttpSource

export interface SourceStatus {
  id: string
  state: 'running' | 'connecting' | 'error' | 'stopped'
  message?: string
  tagCount: number
}

export interface LiveTag extends TagMeta {
  sample?: TagSample
}

export interface DataSnapshot {
  sources: SourceConfig[]
  statuses: SourceStatus[]
  tags: LiveTag[]
}

// ---------- Projects ----------

export interface ProjectManifest {
  id: string
  name: string
  description: string
  template: string
  createdAt: string
  updatedAt: string
  sources: SourceConfig[]
}

export interface ProjectSummary {
  id: string
  name: string
  description: string
  template: string
  updatedAt: string
  path: string
}

export interface TemplateInfo {
  id: string
  name: string
  description: string
  category: 'plant' | 'app'
  /** Short labels for what the template shows, e.g. "OEE", "Downtime". */
  highlights: string[]
  /** Screenshot as a data URL, when one has been captured. */
  preview?: string
}

export interface FileEntry {
  path: string
  size: number
}

// ---------- Chat / agent ----------

export type ToolStatus = 'running' | 'done' | 'error'

/**
 * A file attached to a chat message. Images reach the model as pictures; text
 * files (CSV, JSON, logs, code) are placed in the message as text.
 */
export interface ChatAttachment {
  name: string
  kind: 'image' | 'text'
  /** image/png, image/jpeg, image/webp for images; a best guess for text. */
  mime: string
  /** Base64 without a data: prefix for images; the file's contents for text. */
  data: string
}

export type ChatBlock =
  | { type: 'text'; text: string }
  | { type: 'attachment'; name: string; kind: 'image' | 'text' }
  | { type: 'tool'; id: string; name: string; label: string; status: ToolStatus }

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  blocks: ChatBlock[]
  /** Set when the turn ended in an error the user should see. */
  error?: { kind: AgentErrorKind; message: string }
}

export type AgentErrorKind = 'auth' | 'rate_limit' | 'network' | 'refusal' | 'truncated' | 'other'

export type AgentEvent =
  | { type: 'message'; projectId: string; message: ChatMessage }
  | { type: 'text'; projectId: string; messageId: string; delta: string }
  | { type: 'tool'; projectId: string; messageId: string; block: Extract<ChatBlock, { type: 'tool' }> }
  | { type: 'error'; projectId: string; messageId: string; error: { kind: AgentErrorKind; message: string } }
  | { type: 'files'; projectId: string }
  | { type: 'done'; projectId: string }

// ---------- Runtime ----------

export interface OpenProject {
  manifest: ProjectManifest
  previewUrl: string
  chat: ChatMessage[]
  busy: boolean
  publish: PublishInfo | null
}

export interface PublishInfo {
  port: number
  urls: string[]
  builtAt: string
}

export type ProviderId = 'gemini' | 'groq' | 'openrouter' | 'xai'

export interface Settings {
  provider: ProviderId
  model: string
  /**
   * Where the key in use comes from. 'saved' is the user's own key; 'builtin' is
   * the key compiled into the app, which needs no setup.
   */
  keySource: 'saved' | 'environment' | 'builtin' | 'none'
  /** True when the app ships with a key for the current provider. */
  hasBuiltinKey: boolean
  workspaceDir: string
  version: string
}

export interface ModelOption {
  id: string
  note: string
}

export interface ProviderInfo {
  id: ProviderId
  name: string
  /** OpenAI-compatible base URL; `/chat/completions` and `/models` are appended. */
  baseUrl: string
  /** Environment variables checked, in order, when no key is saved. */
  envVars: string[]
  keyUrl: string
  keyPlaceholder: string
  note: string
  defaultModel: string
  /** Suggestions only — any model id the provider serves can be typed in Settings. */
  models: ModelOption[]
}

export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPlaceholder: 'Paste your Gemini API key',
    note: 'Free tier available with a Google AI Studio key.',
    // Use Google's "-latest" aliases rather than dated model ids: Google retires
    // dated ids for new keys (gemini-2.5-flash stopped working for them in 2026),
    // while the aliases keep pointing at a model that exists.
    defaultModel: 'gemini-flash-lite-latest',
    models: [
      { id: 'gemini-flash-lite-latest', note: 'Recommended — free tier, fast, reliably available' },
      { id: 'gemini-flash-latest', note: 'Stronger; on the free tier it can be slow or unavailable at busy times' },
      { id: 'gemini-pro-latest', note: 'Strongest; needs a paid Gemini plan' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    envVars: ['GROQ_API_KEY'],
    keyUrl: 'https://console.groq.com/keys',
    keyPlaceholder: 'gsk_…',
    note: 'Free tier with per-minute token limits; very fast.',
    defaultModel: 'openai/gpt-oss-120b',
    models: [
      { id: 'openai/gpt-oss-120b', note: 'Recommended on Groq' },
      { id: 'moonshotai/kimi-k2-instruct', note: 'Strong at tool use' },
      { id: 'llama-3.3-70b-versatile', note: 'Widely available' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    envVars: ['OPENROUTER_API_KEY'],
    keyUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'sk-or-…',
    note: 'Model ids ending in ":free" cost nothing; pick one that supports tools.',
    defaultModel: 'qwen/qwen3-coder:free',
    models: [{ id: 'qwen/qwen3-coder:free', note: 'Free coding model' }],
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    baseUrl: 'https://api.x.ai/v1',
    envVars: ['XAI_API_KEY'],
    keyUrl: 'https://console.x.ai',
    keyPlaceholder: 'xai-…',
    note: 'Uses xAI credits; no permanent free tier.',
    defaultModel: 'grok-code-fast-1',
    models: [{ id: 'grok-code-fast-1', note: 'Fast coding model' }],
  },
]

export const DEFAULT_PROVIDER: ProviderId = 'gemini'

export function providerInfo(id: string | undefined): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]!
}

// ---------- IPC surface exposed to the renderer as `window.bullet` ----------

export type AuthProvider = 'github' | 'google'

export interface AuthUser {
  id: string
  provider: AuthProvider
  name: string
  email: string | null
  login: string | null
}

export interface AuthSession {
  user: AuthUser | null
  /** Base URL of the sign-in server, empty when the build has none. */
  server: string
  /** True when the server could not be reached and the saved account is in use. */
  offline?: boolean
  /** Why the user was signed out, if they were. */
  message?: string
}

/** Output from, or the end of, an integrated terminal. */
export type TerminalEvent = { type: 'data'; id: string; data: string } | { type: 'exit'; id: string; code: number }

export interface BulletApi {
  auth: {
    session(): Promise<AuthSession>
    signIn(provider: AuthProvider): Promise<AuthSession>
    cancel(): Promise<void>
    signOut(): Promise<AuthSession>
  }
  templates: {
    list(): Promise<TemplateInfo[]>
  }
  projects: {
    list(): Promise<ProjectSummary[]>
    create(input: { name: string; templateId: string }): Promise<ProjectManifest>
    open(id: string): Promise<OpenProject>
    close(id: string): Promise<void>
    rename(id: string, name: string): Promise<ProjectManifest>
    remove(id: string): Promise<void>
    reveal(id: string): Promise<void>
  }
  files: {
    list(id: string): Promise<FileEntry[]>
    read(id: string, path: string): Promise<string>
    write(id: string, path: string, content: string): Promise<void>
  }
  agent: {
    send(id: string, text: string, attachments?: ChatAttachment[]): Promise<void>
    stop(id: string): Promise<void>
    clear(id: string): Promise<void>
    onEvent(listener: (event: AgentEvent) => void): () => void
  }
  data: {
    snapshot(id: string): Promise<DataSnapshot>
    saveSource(id: string, source: SourceConfig): Promise<void>
    removeSource(id: string, sourceId: string): Promise<void>
  }
  terminal: {
    /** Starts a shell in the project folder and returns its id. */
    create(projectId: string, cols: number, rows: number): Promise<string>
    write(id: string, data: string): Promise<void>
    resize(id: string, cols: number, rows: number): Promise<void>
    kill(id: string): Promise<void>
    onEvent(listener: (event: TerminalEvent) => void): () => void
  }
  publish: {
    start(id: string): Promise<PublishInfo>
    stop(id: string): Promise<void>
  }
  settings: {
    get(): Promise<Settings>
    /** Saves (or with null, removes) the key for the current provider. */
    setApiKey(key: string | null): Promise<Settings>
    setProvider(provider: ProviderId): Promise<Settings>
    setModel(model: string): Promise<Settings>
    /** Model ids the current provider offers to this key. */
    listModels(): Promise<string[]>
  }
  shell: {
    openExternal(url: string): Promise<void>
  }
}
