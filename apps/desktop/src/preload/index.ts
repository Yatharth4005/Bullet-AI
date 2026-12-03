import { contextBridge, ipcRenderer } from 'electron'
import type { AgentEvent, BulletApi, TerminalEvent } from '../shared/types.ts'

const call =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args)

const api = {
  auth: { session: call('auth.session'), signIn: call('auth.signIn'), cancel: call('auth.cancel'), signOut: call('auth.signOut') },
  templates: { list: call('templates.list') },
  projects: {
    list: call('projects.list'),
    create: call('projects.create'),
    open: call('projects.open'),
    close: call('projects.close'),
    rename: call('projects.rename'),
    remove: call('projects.remove'),
    reveal: call('projects.reveal'),
  },
  files: { list: call('files.list'), read: call('files.read'), write: call('files.write') },
  agent: {
    send: call('agent.send'),
    stop: call('agent.stop'),
    clear: call('agent.clear'),
    onEvent(listener: (event: AgentEvent) => void) {
      const handler = (_: unknown, event: AgentEvent) => listener(event)
      ipcRenderer.on('agent:event', handler)
      return () => ipcRenderer.removeListener('agent:event', handler)
    },
  },
  data: {
    snapshot: call('data.snapshot'),
    saveSource: call('data.saveSource'),
    removeSource: call('data.removeSource'),
  },
  publish: { start: call('publish.start'), stop: call('publish.stop') },
  terminal: {
    create: call('terminal.create'),
    write: call('terminal.write'),
    resize: call('terminal.resize'),
    kill: call('terminal.kill'),
    onEvent(listener: (event: TerminalEvent) => void) {
      const handler = (_: unknown, event: TerminalEvent) => listener(event)
      ipcRenderer.on('terminal:event', handler)
      return () => ipcRenderer.removeListener('terminal:event', handler)
    },
  },
  settings: {
    get: call('settings.get'),
    setApiKey: call('settings.setApiKey'),
    setProvider: call('settings.setProvider'),
    setModel: call('settings.setModel'),
    listModels: call('settings.listModels'),
  },
  shell: { openExternal: call('shell.openExternal') },
} as unknown as BulletApi

contextBridge.exposeInMainWorld('bullet', api)
