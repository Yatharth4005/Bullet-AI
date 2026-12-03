import { ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import type { AuthProvider, BulletApi, ProviderId, SourceConfig } from '../shared/types.ts'
import { normalizeAttachments } from './attachments.ts'
import { createTerminal, killTerminal, resizeTerminal, writeTerminal } from './terminal.ts'
import { cancelSignIn, getSession, signIn, signOut } from './auth.ts'
import { projectDir } from './paths.ts'
import { listProjectFiles, readProjectFile, writeProjectFile } from './projectFiles.ts'
import { createProject, deleteProject, listProjects, listTemplates, renameProject } from './projects.ts'
import * as runtime from './runtime.ts'
import { getSettings, setApiKey, setModel, setProvider } from './settings.ts'

type Handler = (...args: never[]) => unknown

/** Channel name → implementation. Channel names mirror `window.bullet.<group>.<method>`. */
const handlers: Record<string, Handler> = {
  'auth.session': () => getSession(),
  'auth.signIn': (provider: AuthProvider) => {
    if (provider !== 'github' && provider !== 'google') throw new Error('Unknown sign-in provider.')
    return signIn(provider)
  },
  'auth.cancel': () => cancelSignIn(),
  'auth.signOut': async () => {
    // Stop this account's previews, published screens and data sources first.
    await runtime.shutdownAll()
    return signOut()
  },

  'templates.list': () => listTemplates(),

  'projects.list': () => listProjects(),
  'projects.create': (input: { name: string; templateId: string }) =>
    createProject({ name: String(input?.name ?? ''), templateId: String(input?.templateId ?? '') }),
  'projects.open': (id: string) => runtime.openProject(id),
  'projects.close': (id: string) => runtime.closeProject(id),
  'projects.rename': async (id: string, name: string) => {
    const manifest = await renameProject(id, String(name))
    await runtime.updateManifestName(id, manifest)
    return manifest
  },
  'projects.remove': async (id: string) => {
    await runtime.shutdownProject(id)
    await deleteProject(id)
  },
  'projects.reveal': async (id: string) => {
    await shell.openPath(projectDir(id))
  },

  'files.list': (id: string) => listProjectFiles(projectDir(id)),
  'files.read': (id: string, path: string) => readProjectFile(projectDir(id), path),
  'files.write': (id: string, path: string, content: string) => writeProjectFile(projectDir(id), path, String(content)),

  'agent.send': (id: string, text: string, attachments?: unknown) =>
    runtime.sendToAgent(id, String(text ?? ''), normalizeAttachments(attachments)),
  'agent.stop': (id: string) => runtime.stopAgent(id),
  'agent.clear': (id: string) => runtime.clearChat(id),

  'terminal.create': (projectId: string, cols: number, rows: number) => createTerminal(String(projectId), cols, rows),
  'terminal.write': (id: string, data: string) => writeTerminal(String(id), data),
  'terminal.resize': (id: string, cols: number, rows: number) => resizeTerminal(String(id), cols, rows),
  'terminal.kill': (id: string) => killTerminal(String(id)),

  'data.snapshot': (id: string) => runtime.dataSnapshot(id),
  'data.saveSource': (id: string, source: SourceConfig) => runtime.saveSource(id, source),
  'data.removeSource': (id: string, sourceId: string) => runtime.removeSource(id, sourceId),

  'publish.start': (id: string) => runtime.startPublish(id),
  'publish.stop': (id: string) => runtime.stopPublish(id),

  'settings.get': () => getSettings(),
  'settings.setApiKey': async (key: string | null) => {
    const settings = await setApiKey(key)
    await runtime.refreshCredentials()
    return settings
  },
  'settings.setProvider': async (provider: ProviderId) => {
    const settings = await setProvider(provider)
    await runtime.refreshCredentials()
    return settings
  },
  'settings.setModel': async (model: string) => {
    const settings = await setModel(model)
    await runtime.refreshCredentials()
    return settings
  },
  'settings.listModels': async () => (await runtime.createClient()).listModels(AbortSignal.timeout(15_000)),

  'shell.openExternal': async (url: string) => {
    const parsed = new URL(String(url))
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Only web links can be opened.')
    await shell.openExternal(parsed.toString())
  },
}

export type Channel = {
  [G in keyof BulletApi]: `${G & string}.${keyof BulletApi[G] & string}`
}[keyof BulletApi]

export function registerIpc(): void {
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      // Only the app's own page may call in — never a generated app running in the preview frame.
      if (event.senderFrame !== event.sender.mainFrame) throw new Error('Not allowed.')
      return (handler as (...a: unknown[]) => unknown)(...args)
    })
  }
}
