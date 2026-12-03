import { create } from 'zustand'
import { useTerminals } from './lib/terminals.ts'
import type {
  AgentEvent,
  AuthProvider,
  AuthSession,
  ChatAttachment,
  ChatMessage,
  OpenProject,
  ProjectSummary,
  PublishInfo,
  Settings,
  TemplateInfo,
} from '../../shared/types.ts'

export type Tab = 'preview' | 'code' | 'data'

interface State {
  /** The account state; null until the app has asked the main process. */
  session: AuthSession | null
  /** Which provider's browser sign-in is in progress. */
  signingIn: AuthProvider | null
  authError: string | null
  ready: boolean
  settings: Settings | null
  templates: TemplateInfo[]
  projects: ProjectSummary[]

  /** The project open in the workspace, or null on the home screen. */
  project: OpenProject | null
  opening: boolean
  chat: ChatMessage[]
  busy: boolean
  tab: Tab
  /** Bumped whenever the agent changes files, so file views refresh. */
  filesVersion: number
  /** Bumped to force the preview frame to reload. */
  previewVersion: number

  settingsOpen: boolean
  publishOpen: boolean
  notice: string | null

  loadSession(): Promise<void>
  signIn(provider: AuthProvider): Promise<void>
  cancelSignIn(): Promise<void>
  signOut(): Promise<void>
  init(): Promise<void>
  refreshProjects(): Promise<void>
  createAndOpen(input: { name: string; templateId: string; prompt?: string }): Promise<void>
  openProject(id: string, firstPrompt?: string): Promise<void>
  goHome(): Promise<void>
  removeProject(id: string): Promise<void>
  renameProject(name: string): Promise<void>
  send(text: string, attachments?: ChatAttachment[]): Promise<void>
  stop(): Promise<void>
  clearChat(): Promise<void>
  setTab(tab: Tab): void
  reloadPreview(): void
  setSettings(settings: Settings): void
  setPublish(info: PublishInfo | null): void
  openSettings(open: boolean): void
  openPublish(open: boolean): void
  setNotice(text: string | null): void
}

function message(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err)
  // Electron prefixes errors thrown across IPC; keep only the part worth reading.
  return text.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

function applyEvent(chat: ChatMessage[], event: AgentEvent): ChatMessage[] {
  if (event.type === 'message') {
    const index = chat.findIndex((m) => m.id === event.message.id)
    const copy = { ...event.message, blocks: event.message.blocks.map((b) => ({ ...b })) }
    return index >= 0 ? chat.map((m, i) => (i === index ? copy : m)) : [...chat, copy]
  }
  if (event.type !== 'text' && event.type !== 'tool' && event.type !== 'error') return chat
  return chat.map((m) => {
    if (m.id !== event.messageId) return m
    if (event.type === 'error') return { ...m, error: event.error }
    const blocks = m.blocks.slice()
    if (event.type === 'text') {
      const last = blocks[blocks.length - 1]
      if (last?.type === 'text') blocks[blocks.length - 1] = { ...last, text: last.text + event.delta }
      else blocks.push({ type: 'text', text: event.delta })
    } else {
      const index = blocks.findIndex((b) => b.type === 'tool' && b.id === event.block.id)
      if (index >= 0) blocks[index] = { ...event.block }
      else blocks.push({ ...event.block })
    }
    return { ...m, blocks }
  })
}

let listening = false

export const useStore = create<State>((set, get) => ({
  session: null,
  signingIn: null,
  authError: null,
  ready: false,
  settings: null,
  templates: [],
  projects: [],
  project: null,
  opening: false,
  chat: [],
  busy: false,
  tab: 'preview',
  filesVersion: 0,
  previewVersion: 0,
  settingsOpen: false,
  publishOpen: false,
  notice: null,

  async loadSession() {
    try {
      const session = await window.bullet.auth.session()
      set({ session, authError: session.message ?? null })
    } catch (err) {
      set({ session: { user: null, server: '' }, authError: message(err) })
    }
  },

  async signIn(provider) {
    set({ signingIn: provider, authError: null })
    try {
      const session = await window.bullet.auth.signIn(provider)
      set({ session, signingIn: null })
    } catch (err) {
      set({ signingIn: null, authError: message(err) })
    }
  },

  async cancelSignIn() {
    await window.bullet.auth.cancel()
  },

  async signOut() {
    useTerminals.getState().closeAll()
    const session = await window.bullet.auth.signOut()
    set({ session, ready: false, project: null, projects: [], chat: [], busy: false, notice: null, authError: null })
  },

  async init() {
    if (!listening) {
      listening = true
      window.bullet.agent.onEvent((event) => {
        const { project } = get()
        if (!project || event.projectId !== project.manifest.id) return
        if (event.type === 'done') set({ busy: false })
        else if (event.type === 'files') set((s) => ({ filesVersion: s.filesVersion + 1 }))
        else set((s) => ({ chat: applyEvent(s.chat, event) }))
      })
    }
    const [settings, templates, projects] = await Promise.all([
      window.bullet.settings.get(),
      window.bullet.templates.list(),
      window.bullet.projects.list(),
    ])
    set({ settings, templates, projects, ready: true })
  },

  async refreshProjects() {
    set({ projects: await window.bullet.projects.list() })
  },

  async createAndOpen({ name, templateId, prompt }) {
    try {
      const manifest = await window.bullet.projects.create({ name, templateId })
      await get().openProject(manifest.id, prompt)
    } catch (err) {
      set({ notice: `Could not create the project: ${message(err)}` })
    }
  },

  async openProject(id, firstPrompt) {
    set({ opening: true, notice: null })
    try {
      const project = await window.bullet.projects.open(id)
      set({ project, chat: project.chat, busy: project.busy, tab: 'preview', opening: false })
      if (firstPrompt) await get().send(firstPrompt)
    } catch (err) {
      set({ opening: false, notice: `Could not open the project: ${message(err)}` })
    }
  },

  async goHome() {
    const { project } = get()
    useTerminals.getState().closeAll()
    set({ project: null, chat: [], busy: false, publishOpen: false })
    if (project) await window.bullet.projects.close(project.manifest.id).catch(() => {})
    await get().refreshProjects()
  },

  async removeProject(id) {
    try {
      await window.bullet.projects.remove(id)
    } catch (err) {
      set({ notice: `Could not delete the project: ${message(err)}` })
    }
    await get().refreshProjects()
  },

  async renameProject(name) {
    const { project } = get()
    if (!project || !name.trim() || name.trim() === project.manifest.name) return
    const manifest = await window.bullet.projects.rename(project.manifest.id, name)
    set({ project: { ...project, manifest: { ...project.manifest, name: manifest.name } } })
  },

  async send(text, attachments = []) {
    const { project, busy } = get()
    if (!project || busy || (!text.trim() && attachments.length === 0)) return
    set({ busy: true })
    try {
      // Only the fields the main process needs; previews stay in the renderer.
      const files = attachments.map(({ name, kind, mime, data }) => ({ name, kind, mime, data }))
      await window.bullet.agent.send(project.manifest.id, text, files)
    } catch (err) {
      set({ busy: false, notice: message(err) })
    }
  },

  async stop() {
    const { project } = get()
    if (project) await window.bullet.agent.stop(project.manifest.id)
  },

  async clearChat() {
    const { project } = get()
    if (!project) return
    await window.bullet.agent.clear(project.manifest.id)
    set({ chat: [], busy: false })
  },

  setTab: (tab) => set({ tab }),
  reloadPreview: () => set((s) => ({ previewVersion: s.previewVersion + 1 })),
  setSettings: (settings) => set({ settings }),
  setPublish: (info) => set((s) => (s.project ? { project: { ...s.project, publish: info } } : {})),
  openSettings: (open) => set({ settingsOpen: open }),
  openPublish: (open) => set({ publishOpen: open }),
  setNotice: (notice) => set({ notice }),
}))

export { message as errorText }
