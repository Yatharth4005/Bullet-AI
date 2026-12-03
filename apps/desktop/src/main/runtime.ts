import { readFileSync } from 'node:fs'
import path from 'node:path'
import { killAllTerminals, killProjectTerminals } from './terminal.ts'
import {
  DEFAULT_PROVIDER,
  providerInfo,
  type ProviderId,
  type AgentEvent,
  type DataSnapshot,
  type ChatAttachment,
  type OpenProject,
  type ProjectManifest,
  type PublishInfo,
  type SimTag,
  type SimulatorSource,
  type SourceConfig,
} from '../shared/types.ts'
import { AgentSession, MissingCredentialsError } from './agent.ts'
import { buildSystemPrompt } from './agentPrompt.ts'
import { TagHub } from './hub.ts'
import { projectDir, runtimeNodeModules, sdkDir } from './paths.ts'
import { startPreview, type Preview } from './preview.ts'
import { readManifest, writeManifest } from './projectFiles.ts'
import { publishProject, type Published } from './publish.ts'
import { LlmClient } from './llm.ts'
import { currentModel, currentProvider, resolveApiKey } from './settings.ts'
import type { ProjectBuildPaths } from './viteConfig.ts'

/** Everything that is alive for one project: its tag gateway, preview server, agent and LAN server. */
interface Runtime {
  id: string
  dir: string
  manifest: ProjectManifest
  hub: TagHub
  agent: AgentSession
  preview: Preview | null
  published: Published | null
  /** True while the project is open in the workspace. */
  open: boolean
}

const runtimes = new Map<string, Runtime>()
const starting = new Map<string, Promise<Runtime>>()
let emitToUi: (event: AgentEvent) => void = () => {}
let systemPrompt: string | null = null
let model = ''
let provider: ProviderId = DEFAULT_PROVIDER

export function setEventSink(sink: (event: AgentEvent) => void): void {
  emitToUi = sink
}

/** Re-read the provider and model after Settings change, so the next turn uses them. */
export async function refreshCredentials(): Promise<void> {
  provider = await currentProvider()
  model = await currentModel()
}

function buildPaths(dir: string): ProjectBuildPaths {
  return { projectDir: dir, sdkDir: sdkDir(), runtimeNodeModules: runtimeNodeModules() }
}

/** A client for the provider chosen in Settings, using its saved key or environment variable. */
export async function createClient(): Promise<LlmClient> {
  const info = providerInfo(provider)
  const resolved = await resolveApiKey()
  if (!resolved) throw new MissingCredentialsError(info.name)
  return new LlmClient({
    baseUrl: info.baseUrl,
    apiKey: resolved.key,
    // OpenRouter shows this app name in its usage dashboard.
    headers: info.id === 'openrouter' ? { 'X-Title': 'Bullet AI' } : undefined,
  })
}

async function applySimulatedTags(rt: Runtime, upsert: SimTag[], remove: string[]): Promise<string> {
  let sim = rt.manifest.sources.find((s): s is SimulatorSource => s.type === 'simulator')
  if (!sim) {
    sim = { id: 'simulator', type: 'simulator', name: 'Simulator', enabled: true, intervalMs: 1000, tags: [] }
    rt.manifest.sources.push(sim)
  }
  const byName = new Map(sim.tags.map((t) => [t.name, t]))
  for (const name of remove) byName.delete(name)
  for (const tag of upsert) byName.set(tag.name, tag)
  sim.tags = [...byName.values()]
  sim.enabled = true
  await writeManifest(rt.dir, rt.manifest)
  rt.hub.setSources(rt.manifest.sources)
  return `Simulator now provides ${sim.tags.length} tag${sim.tags.length === 1 ? '' : 's'}: ${sim.tags.map((t) => t.name).join(', ') || '(none)'}.`
}

async function createRuntime(id: string): Promise<Runtime> {
  const dir = projectDir(id)
  const manifest = await readManifest(dir)
  const hub = new TagHub()
  hub.setSources(manifest.sources)
  systemPrompt ??= buildSystemPrompt(readFileSync(path.join(sdkDir(), 'AGENT_GUIDE.md'), 'utf8'))
  if (!model) await refreshCredentials()

  const rt: Runtime = { id, dir, manifest, hub, preview: null, published: null, open: false, agent: null as never }
  rt.agent = new AgentSession({
    projectId: id,
    projectDir: dir,
    systemPrompt,
    createClient,
    model: () => model,
    providerName: () => providerInfo(provider).name,
    emit: (e) => emitToUi(e),
    onTurnStart: () => rt.preview?.clearRuntimeErrors(),
    tools: {
      projectDir: dir,
      listTags: () => hub.listTags(),
      setSimulatedTags: (upsert, remove) => applySimulatedTags(rt, upsert, remove),
      checkApp: async () => (rt.preview ? rt.preview.check() : []),
      onFilesChanged: () => emitToUi({ type: 'files', projectId: id }),
    },
  })
  await rt.agent.load()
  runtimes.set(id, rt)
  return rt
}

function getRuntime(id: string): Promise<Runtime> {
  const existing = runtimes.get(id)
  if (existing) return Promise.resolve(existing)
  let pending = starting.get(id)
  if (!pending) {
    pending = createRuntime(id).finally(() => starting.delete(id))
    starting.set(id, pending)
  }
  return pending
}

async function disposeIfIdle(rt: Runtime): Promise<void> {
  if (rt.open || rt.published) return
  rt.agent.stop()
  runtimes.delete(rt.id)
  await rt.preview?.close().catch(() => {})
  rt.hub.dispose()
}

export async function openProject(id: string): Promise<OpenProject> {
  const rt = await getRuntime(id)
  rt.open = true
  rt.preview ??= await startPreview(buildPaths(rt.dir), rt.hub)
  return {
    manifest: rt.manifest,
    previewUrl: rt.preview.url,
    chat: rt.agent.transcript,
    busy: rt.agent.busy,
    publish: rt.published?.info ?? null,
  }
}

export async function closeProject(id: string): Promise<void> {
  killProjectTerminals(id)
  const rt = runtimes.get(id)
  if (!rt) return
  rt.open = false
  rt.agent.stop()
  const preview = rt.preview
  rt.preview = null
  await preview?.close().catch(() => {})
  await disposeIfIdle(rt)
}

/** Stop everything for a project (used before it is deleted). */
export async function shutdownProject(id: string): Promise<void> {
  killProjectTerminals(id)
  const rt = runtimes.get(id)
  if (!rt) return
  rt.open = false
  const published = rt.published
  rt.published = null
  await published?.close().catch(() => {})
  const preview = rt.preview
  rt.preview = null
  await preview?.close().catch(() => {})
  await disposeIfIdle(rt)
}

export async function shutdownAll(): Promise<void> {
  killAllTerminals()
  await Promise.all([...runtimes.keys()].map((id) => shutdownProject(id)))
}

export async function updateManifestName(id: string, manifest: ProjectManifest): Promise<void> {
  const rt = runtimes.get(id)
  if (rt) rt.manifest.name = manifest.name
}

/** Compile the open project and return any build or page errors. */
export async function checkProject(id: string) {
  return (await runtimes.get(id)?.preview?.check()) ?? []
}

// ---- agent ----

export async function sendToAgent(id: string, text: string, attachments: ChatAttachment[] = []): Promise<void> {
  const rt = await getRuntime(id)
  // Runs for the length of the turn; progress reaches the UI as events.
  void rt.agent.send(text, attachments)
}

export async function stopAgent(id: string): Promise<void> {
  runtimes.get(id)?.agent.stop()
}

export async function clearChat(id: string): Promise<void> {
  const rt = await getRuntime(id)
  await rt.agent.clear()
}

// ---- data ----

export async function dataSnapshot(id: string): Promise<DataSnapshot> {
  const rt = await getRuntime(id)
  return { sources: rt.manifest.sources, statuses: rt.hub.statuses(), tags: rt.hub.listTags() }
}

export async function saveSource(id: string, source: SourceConfig): Promise<void> {
  const rt = await getRuntime(id)
  const index = rt.manifest.sources.findIndex((s) => s.id === source.id)
  if (index >= 0) rt.manifest.sources[index] = source
  else rt.manifest.sources.push(source)
  await writeManifest(rt.dir, rt.manifest)
  rt.hub.setSources(rt.manifest.sources)
}

export async function removeSource(id: string, sourceId: string): Promise<void> {
  const rt = await getRuntime(id)
  rt.manifest.sources = rt.manifest.sources.filter((s) => s.id !== sourceId)
  await writeManifest(rt.dir, rt.manifest)
  rt.hub.setSources(rt.manifest.sources)
}

// ---- publish ----

export async function startPublish(id: string): Promise<PublishInfo> {
  const rt = await getRuntime(id)
  const previous = rt.published
  rt.published = null
  await previous?.close().catch(() => {})
  rt.published = await publishProject(buildPaths(rt.dir), rt.hub, previous?.info.port ?? 8080)
  return rt.published.info
}

export async function stopPublish(id: string): Promise<void> {
  const rt = runtimes.get(id)
  if (!rt?.published) return
  const published = rt.published
  rt.published = null
  await published.close().catch(() => {})
  await disposeIfIdle(rt)
}
