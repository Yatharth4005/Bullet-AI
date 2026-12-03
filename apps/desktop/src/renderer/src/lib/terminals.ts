import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { create } from 'zustand'

/**
 * Terminal sessions for the open project. Each xterm instance renders into its
 * own detached element, which the panel attaches while visible, so a terminal
 * keeps its scrollback and running process when the panel is hidden or the
 * Output tab is shown.
 */

export interface TerminalTab {
  id: string
  title: string
  exited: boolean
}

interface Live {
  term: Terminal
  fit: FitAddon
  element: HTMLDivElement
}

const live = new Map<string, Live>()

const THEME = {
  background: '#0f1113',
  foreground: '#e7e9eb',
  cursor: '#f4743b',
  cursorAccent: '#0f1113',
  selectionBackground: 'rgba(244, 116, 59, 0.3)',
  black: '#16181b',
  red: '#ef6a6a',
  green: '#4cc38a',
  yellow: '#e5b23a',
  blue: '#6fb3f2',
  magenta: '#c678dd',
  cyan: '#56b6c2',
  white: '#b6bbc1',
  brightBlack: '#5c636b',
  brightRed: '#ff8a8a',
  brightGreen: '#6fdca4',
  brightYellow: '#f2c75c',
  brightBlue: '#8cc6f7',
  brightMagenta: '#d79ae8',
  brightCyan: '#7fcfd9',
  brightWhite: '#f2f3f4',
}

interface TerminalState {
  tabs: TerminalTab[]
  active: string | null
  error: string | null
  /** True while a shell is being started. */
  starting: boolean
  /** Opens a new shell in the project folder. */
  add(projectId: string): Promise<void>
  select(id: string): void
  close(id: string): void
  /** Ends every terminal, e.g. when leaving the project. */
  closeAll(): void
}

let listening = false
let counter = 0

function listen(): void {
  if (listening) return
  listening = true
  window.bullet.terminal.onEvent((event) => {
    const session = live.get(event.id)
    if (!session) return
    if (event.type === 'data') {
      session.term.write(event.data)
    } else {
      session.term.write(`\r\n\x1b[90m[process exited with code ${event.code}]\x1b[0m\r\n`)
      useTerminals.setState((s) => ({ tabs: s.tabs.map((t) => (t.id === event.id ? { ...t, exited: true } : t)) }))
    }
  })
}

export const useTerminals = create<TerminalState>((set, get) => ({
  tabs: [],
  active: null,
  error: null,
  starting: false,

  async add(projectId) {
    listen()
    set({ starting: true })
    const term = new Terminal({
      fontFamily: "'IBM Plex Mono', 'Cascadia Code', Consolas, monospace",
      fontSize: 12.5,
      lineHeight: 1.25,
      cursorBlink: true,
      scrollback: 5000,
      allowProposedApi: false,
      theme: THEME,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    const element = document.createElement('div')
    element.className = 'h-full w-full'
    let id: string
    try {
      id = await window.bullet.terminal.create(projectId, term.cols, term.rows)
    } catch (err) {
      term.dispose()
      set({ starting: false, error: err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err) })
      return
    }
    live.set(id, { term, fit, element })
    term.onData((data) => void window.bullet.terminal.write(id, data))
    term.onResize(({ cols, rows }) => void window.bullet.terminal.resize(id, cols, rows))
    counter += 1
    set((s) => ({ tabs: [...s.tabs, { id, title: `powershell ${counter}`, exited: false }], active: id, error: null, starting: false }))
  },

  select(id) {
    set({ active: id })
  },

  close(id) {
    void window.bullet.terminal.kill(id)
    live.get(id)?.term.dispose()
    live.delete(id)
    const tabs = get().tabs.filter((t) => t.id !== id)
    set({ tabs, active: get().active === id ? (tabs[tabs.length - 1]?.id ?? null) : get().active })
  },

  closeAll() {
    for (const t of get().tabs) {
      void window.bullet.terminal.kill(t.id)
      live.get(t.id)?.term.dispose()
      live.delete(t.id)
    }
    counter = 0
    set({ tabs: [], active: null, error: null })
  },
}))

/**
 * Shows a terminal inside `host`: opens it on first use, then fits it to the
 * host and keeps it fitted. Returns a cleanup that detaches it (the shell keeps running).
 */
export function attachTerminal(id: string, host: HTMLElement): () => void {
  const session = live.get(id)
  if (!session) return () => {}
  host.appendChild(session.element)
  if (!session.term.element) session.term.open(session.element)
  const refit = () => {
    if (host.clientWidth > 0 && host.clientHeight > 0) session.fit.fit()
  }
  refit()
  session.term.focus()
  const observer = new ResizeObserver(refit)
  observer.observe(host)
  return () => {
    observer.disconnect()
    if (session.element.parentElement === host) host.removeChild(session.element)
  }
}
