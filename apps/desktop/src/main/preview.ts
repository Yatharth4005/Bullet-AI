import { promises as fs } from 'node:fs'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { createLogger, createServer, type Plugin, type ViteDevServer } from 'vite'
import { TAGS_SOCKET_PATH } from '@bullet/plant/protocol'
import type { TagHub } from './hub.ts'
import { listProjectFiles } from './projectFiles.ts'
import { baseProjectConfig, type ProjectBuildPaths } from './viteConfig.ts'

export interface AppProblem {
  kind: 'build' | 'runtime'
  message: string
  file?: string
}

export interface Preview {
  url: string
  /** Compile every source file and collect errors reported by the running page. */
  check(): Promise<AppProblem[]>
  /** Forget runtime errors seen so far (call before a new round of edits). */
  clearRuntimeErrors(): void
  close(): Promise<void>
}

const ANSI = /\u001b\[[0-9;]*m/g
const SOURCE_FILE = /\.(tsx?|jsx?|css)$/
const LOG_PATH = '/__bullet/log'

/** Reports uncaught page errors back to the app so the agent can see and fix them. */
const REPORTER = `
const send = (message, stack) => {
  try {
    fetch(${JSON.stringify(LOG_PATH)}, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: String(message).slice(0, 2000), stack: String(stack || '').slice(0, 4000) }),
    }).catch(() => {})
  } catch {}
}
window.addEventListener('error', (e) => send(e.message, e.error && e.error.stack))
window.addEventListener('unhandledrejection', (e) => send((e.reason && e.reason.message) || e.reason, e.reason && e.reason.stack))
`

function bulletPlugin(hub: TagHub, onRuntimeError: (p: AppProblem) => void): Plugin {
  return {
    name: 'bullet:preview',
    transformIndexHtml() {
      return [{ tag: 'script', children: REPORTER, injectTo: 'head-prepend' }]
    },
    configureServer(server) {
      server.middlewares.use(LOG_PATH, (req, res) => {
        let body = ''
        req.on('data', (chunk: Buffer) => {
          if (body.length < 16_000) body += chunk.toString('utf8')
        })
        req.on('end', () => {
          try {
            const { message, stack } = JSON.parse(body) as { message?: string; stack?: string }
            if (message) {
              const where = stack?.split('\n').find((l) => l.includes('/src/'))?.trim()
              onRuntimeError({ kind: 'runtime', message: where ? `${message}\n  ${where}` : message })
            }
          } catch {
            // malformed report — ignore
          }
          res.statusCode = 204
          res.end()
        })
      })
      server.httpServer?.on('upgrade', (req, socket, head) => {
        if (req.url?.split('?')[0] === TAGS_SOCKET_PATH) hub.handleUpgrade(req, socket, head)
      })
    },
  }
}

export async function startPreview(paths: ProjectBuildPaths, hub: TagHub): Promise<Preview> {
  let runtimeErrors: AppProblem[] = []
  const pushRuntime = (p: AppProblem) => {
    if (runtimeErrors.some((e) => e.message === p.message)) return
    runtimeErrors.push(p)
    if (runtimeErrors.length > 20) runtimeErrors.shift()
  }

  const logger = createLogger('error', { allowClearScreen: false })
  // Vite's own error output is surfaced through check(); keep the app's console quiet.
  logger.error = () => {}

  const base = baseProjectConfig(paths)
  const server: ViteDevServer = await createServer({
    ...base,
    customLogger: logger,
    plugins: [...(base.plugins ?? []), bulletPlugin(hub, pushRuntime)],
    server: {
      host: '127.0.0.1',
      port: 5180,
      strictPort: false,
      fs: {
        strict: true,
        allow: [paths.projectDir, paths.sdkDir, await fs.realpath(paths.runtimeNodeModules)],
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
  })
  await server.listen()
  const address = server.httpServer?.address() as AddressInfo | null
  if (!address) throw new Error('The preview server did not start.')
  const url = `http://127.0.0.1:${address.port}/`

  const check = async (): Promise<AppProblem[]> => {
    const problems: AppProblem[] = []
    const files = await listProjectFiles(paths.projectDir)
    if (!files.some((f) => f.path === 'index.html')) {
      problems.push({ kind: 'build', message: 'index.html is missing — the app has no entry page.', file: 'index.html' })
    }
    for (const f of files) {
      if (!f.path.startsWith('src/') || !SOURCE_FILE.test(f.path)) continue
      try {
        await server.transformRequest('/' + f.path)
      } catch (err) {
        const e = err as { message?: string; frame?: string; loc?: { line?: number; column?: number } }
        const where = e.loc?.line ? `:${e.loc.line}${e.loc.column !== undefined ? `:${e.loc.column}` : ''}` : ''
        const frame = e.frame ? `\n${e.frame.replace(ANSI, '')}` : ''
        problems.push({
          kind: 'build',
          file: f.path,
          message: `${f.path}${where} — ${(e.message ?? String(err)).replace(ANSI, '').split(path.sep).join('/')}${frame}`.slice(0, 3000),
        })
      }
    }
    // Give hot reload a moment to run the new code before reading page errors.
    await new Promise((r) => setTimeout(r, 900))
    return problems.concat(runtimeErrors)
  }

  return {
    url,
    check,
    clearRuntimeErrors: () => {
      runtimeErrors = []
    },
    close: () => server.close(),
  }
}
