import { createReadStream, promises as fs } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { build } from 'vite'
import { TAGS_SOCKET_PATH } from '@bullet/plant/protocol'
import type { PublishInfo } from '../shared/types.ts'
import type { TagHub } from './hub.ts'
import { baseProjectConfig, type ProjectBuildPaths } from './viteConfig.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
}

export interface Published {
  info: PublishInfo
  close(): Promise<void>
}

/** Build the project to static files under `.bullet/dist`. */
export async function buildProject(paths: ProjectBuildPaths): Promise<string> {
  const outDir = path.join(paths.projectDir, '.bullet', 'dist')
  await build({
    ...baseProjectConfig(paths),
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  })
  return outDir
}

function lanAddresses(): string[] {
  const out: string[] = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address)
    }
  }
  return out
}

function listen(server: http.Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off('listening', onListening)
      reject(err)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, '0.0.0.0')
  })
}

/**
 * Build the project and serve it to the local network, with the live tag socket
 * on the same port. The dashboard stays live for as long as Bullet AI is running.
 */
export async function publishProject(paths: ProjectBuildPaths, hub: TagHub, preferredPort = 8080): Promise<Published> {
  const dist = await buildProject(paths)
  const root = await fs.realpath(dist)

  const server = http.createServer((req, res) => {
    void (async () => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405).end()
        return
      }
      let pathname: string
      try {
        pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
      } catch {
        res.writeHead(400).end()
        return
      }
      let file = path.join(root, pathname)
      if (path.relative(root, file).startsWith('..')) {
        res.writeHead(403).end()
        return
      }
      let stat = await fs.stat(file).catch(() => null)
      if (stat?.isDirectory()) {
        file = path.join(file, 'index.html')
        stat = await fs.stat(file).catch(() => null)
      }
      if (!stat?.isFile()) {
        // Single-page app: unknown routes fall back to the entry page; missing assets are 404s.
        if (path.extname(pathname)) {
          res.writeHead(404).end('Not found')
          return
        }
        file = path.join(root, 'index.html')
        stat = await fs.stat(file).catch(() => null)
        if (!stat) {
          res.writeHead(404).end('Not found')
          return
        }
      }
      const ext = path.extname(file).toLowerCase()
      res.writeHead(200, {
        'content-type': TYPES[ext] ?? 'application/octet-stream',
        'content-length': stat.size,
        'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      })
      if (req.method === 'HEAD') res.end()
      else createReadStream(file).pipe(res)
    })().catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })

  server.on('upgrade', (req, socket, head) => {
    if (req.url?.split('?')[0] === TAGS_SOCKET_PATH) hub.handleUpgrade(req, socket, head)
    else socket.destroy()
  })

  let port = preferredPort
  for (let attempt = 0; ; attempt++) {
    try {
      await listen(server, port)
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE' || attempt >= 20) throw err
      port++
    }
  }
  port = (server.address() as AddressInfo).port

  const urls = [...lanAddresses().map((ip) => `http://${ip}:${port}/`), `http://localhost:${port}/`]
  return {
    info: { port, urls, builtAt: new Date().toISOString() },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}
