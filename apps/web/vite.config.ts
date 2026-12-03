import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite'

/**
 * Serves the Vercel functions in api/ during `pnpm dev:web`, so desktop sign-in
 * can be tried locally. On Vercel the same files run as serverless functions.
 * Each file exports Web-standard handlers: `export function GET(request: Request)`.
 */
function devApi(): Plugin {
  return {
    name: 'bullet:dev-api',
    apply: 'serve',
    config(_, { mode }) {
      // Server-only secrets (DATABASE_URL, AUTH_SECRET, OAuth keys) from .env.local.
      // loadEnv lets existing process.env win, so first remove what an earlier load
      // put there; otherwise an edited .env.local would never take effect on reload.
      const g = globalThis as { __bulletEnvKeys?: Set<string> }
      g.__bulletEnvKeys ??= new Set()
      for (const key of g.__bulletEnvKeys) delete process.env[key]
      g.__bulletEnvKeys.clear()
      const env = loadEnv(mode, process.cwd(), '')
      for (const [key, value] of Object.entries(env)) {
        if (key in process.env) continue // a real shell variable keeps priority
        process.env[key] = value
        g.__bulletEnvKeys.add(key)
      }
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
        if (!/^\/api\/[a-z0-9/_-]+$/i.test(url.pathname)) return next()
        void handle(server, req, res, url)
      })
    },
  }
}

async function handle(server: ViteDevServer, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  try {
    const mod = (await server.ssrLoadModule(`${url.pathname}.ts`).catch(() => null)) as Record<string, unknown> | null
    const handler = mod?.[req.method ?? 'GET']
    if (typeof handler !== 'function') {
      res.statusCode = mod ? 405 : 404
      res.end()
      return
    }
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const body = chunks.length && req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined
    const request = new Request(url, {
      method: req.method,
      headers: Object.entries(req.headers).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v.join(', ') : v]])) as [string, string][],
      body,
    })
    const response = (await (handler as (r: Request) => Promise<Response>)(request)) as Response
    res.statusCode = response.status
    response.headers.forEach((value, key) => res.setHeader(key, value))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch (err) {
    server.ssrFixStacktrace(err as Error)
    res.statusCode = 500
    res.setHeader('content-type', 'text/plain; charset=utf-8')
    res.end(err instanceof Error ? err.message : String(err))
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devApi()],
  server: { port: 5300 },
})
