import { app } from 'electron'
import { promises as fs } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const nodeRequire = createRequire(import.meta.url)

/** Where projects live. Override with BULLET_WORKSPACE (used by tests and smoke runs). */
export function workspaceRoot(): string {
  return process.env.BULLET_WORKSPACE || path.join(app.getPath('home'), 'BulletAI')
}

export function projectsDir(): string {
  return path.join(workspaceRoot(), 'projects')
}

export function projectDir(id: string): string {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) throw new Error(`Invalid project id: ${id}`)
  return path.join(projectsDir(), id)
}

/** Source of the `@bullet/plant` package that generated apps import. */
export function sdkDir(): string {
  if (app.isPackaged) return path.join(process.resourcesPath, 'sdk')
  return path.dirname(nodeRequire.resolve('@bullet/plant/package.json'))
}

export function templatesDir(): string {
  if (app.isPackaged) return path.join(process.resourcesPath, 'templates')
  return path.resolve(app.getAppPath(), '../../packages/templates')
}

/** The node_modules folder holding react, recharts, tailwind… that generated apps resolve against. */
export function runtimeNodeModules(): string {
  let dir = path.dirname(nodeRequire.resolve('react/package.json'))
  while (path.basename(dir) !== 'node_modules') {
    const parent = path.dirname(dir)
    if (parent === dir) throw new Error('Could not locate the runtime node_modules folder.')
    dir = parent
  }
  return dir
}

/**
 * Projects contain only their own source. Their imports resolve through a single
 * `node_modules` link at the workspace root that points at the libraries shipped
 * with the app — so nothing is ever installed per project.
 */
export async function ensureWorkspace(): Promise<void> {
  await fs.mkdir(projectsDir(), { recursive: true })
  const link = path.join(workspaceRoot(), 'node_modules')
  const target = runtimeNodeModules()
  const current = await fs.realpath(link).catch(() => null)
  const wanted = await fs.realpath(target)
  if (current === wanted) return
  const stat = await fs.lstat(link).catch(() => null)
  if (stat) {
    // Remove only the link itself. Never recurse: a recursive delete through a
    // junction would wipe the libraries it points at.
    if (!stat.isSymbolicLink()) {
      throw new Error(`${link} exists and is not a link created by Bullet AI. Move or remove it, then restart.`)
    }
    await fs.unlink(link).catch(() => fs.rmdir(link))
  }
  await fs.symlink(target, link, 'junction')
}
