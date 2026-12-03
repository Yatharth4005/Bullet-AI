import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import type { IPty } from '@lydell/node-pty'
import type { TerminalEvent } from '../shared/types.ts'
import { projectDir } from './paths.ts'

/**
 * Integrated terminals: a real shell (PowerShell on Windows) running in the
 * project folder, shown in the bottom panel with xterm.js. node-pty gives the
 * shell a proper console, so prompts, colours, Ctrl+C and full-screen tools work.
 */

// The package is CommonJS with a native addon; load it with require from this ESM bundle.
const nodeRequire = createRequire(import.meta.url)
let ptyModule: typeof import('@lydell/node-pty') | null = null
function pty(): typeof import('@lydell/node-pty') {
  ptyModule ??= nodeRequire('@lydell/node-pty') as typeof import('@lydell/node-pty')
  return ptyModule
}

interface Session {
  projectId: string
  process: IPty
}

const sessions = new Map<string, Session>()
let sink: (event: TerminalEvent) => void = () => {}

export function setTerminalSink(next: (event: TerminalEvent) => void): void {
  sink = next
}

function clampSize(value: unknown, fallback: number, max: number): number {
  const n = Math.floor(Number(value))
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback
}

function shell(): { file: string; args: string[] } {
  if (process.platform === 'win32') return { file: 'powershell.exe', args: ['-NoLogo'] }
  return { file: process.env.SHELL || '/bin/bash', args: ['-l'] }
}

/** The app's own Electron/Vite variables would confuse tools run in the shell. */
function shellEnv(projectId: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined || key.startsWith('ELECTRON_') || key.startsWith('VITE_') || key.startsWith('BULLET_SMOKE')) continue
    env[key] = value
  }
  env.BULLET_PROJECT = projectId
  env.TERM_PROGRAM = 'BulletAI'
  return env
}

export function createTerminal(projectId: string, cols: unknown, rows: unknown): string {
  const cwd = projectDir(projectId)
  const { file, args } = shell()
  const process_ = pty().spawn(file, args, {
    name: 'xterm-256color',
    cols: clampSize(cols, 80, 500),
    rows: clampSize(rows, 24, 200),
    cwd,
    env: shellEnv(projectId),
  })
  const id = randomUUID()
  sessions.set(id, { projectId, process: process_ })
  process_.onData((data) => sink({ type: 'data', id, data }))
  process_.onExit(({ exitCode }) => {
    sessions.delete(id)
    sink({ type: 'exit', id, code: exitCode })
  })
  return id
}

export function writeTerminal(id: string, data: unknown): void {
  if (typeof data !== 'string' || data.length > 1_000_000) return
  sessions.get(id)?.process.write(data)
}

export function resizeTerminal(id: string, cols: unknown, rows: unknown): void {
  const session = sessions.get(id)
  if (!session) return
  try {
    session.process.resize(clampSize(cols, 80, 500), clampSize(rows, 24, 200))
  } catch {
    // The shell may have exited between the resize and now.
  }
}

export function killTerminal(id: string): void {
  const session = sessions.get(id)
  if (!session) return
  sessions.delete(id)
  try {
    session.process.kill()
  } catch {
    // already gone
  }
}

/** Ends every terminal of a project, e.g. when it is closed or deleted. */
export function killProjectTerminals(projectId: string): void {
  for (const [id, session] of sessions) if (session.projectId === projectId) killTerminal(id)
}

/** Ids of the running terminals (used by the smoke harness). */
export function listTerminals(): string[] {
  return [...sessions.keys()]
}

export function killAllTerminals(): void {
  for (const id of [...sessions.keys()]) killTerminal(id)
}
