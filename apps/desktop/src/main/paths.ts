import { app } from 'electron'
import { promises as fs } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const nodeRequire = createRequire(import.meta.url)

/** Where projects live. Override with BULLET_WORKSPACE (used by tests and smoke runs). */
export function workspaceRoot(): string {
  return process.env.BULLET_WORKSPACE || path.join(app.getPath('home'), 'BulletAI')
}

/** Folder name of the signed-in account, or null when signed out. */
let accountKey: string | null = null

/** The shared folder used before accounts existed, and by the test harness. */
function legacyProjectsDir(): string {
  return path.join(workspaceRoot(), 'projects')
}

/**
 * Each account keeps its projects in `users/<account id>/projects`. Every project
 * still sits under the workspace root, so the shared `node_modules` link there
 * resolves for all of them.
 */
export function projectsDir(): string {
  if (accountKey) return path.join(workspaceRoot(), 'users', accountKey, 'projects')
  if (process.env.BULLET_SMOKE) return legacyProjectsDir()
  throw new Error('Sign in to see your projects.')
}

/**
 * Switches the workspace to an account (or to none on sign-out). The first account
 * to sign in on this PC takes over any projects made before sign-in existed.
 */
export async function setWorkspaceUser(id: string | null): Promise<void> {
  if (id !== null && !/^[A-Za-z0-9-]{1,64}$/.test(id)) throw new Error('Invalid account id.')
  accountKey = id
  if (!id) return
  const dir = projectsDir()
  await fs.mkdir(dir, { recursive: true })
  const accounts = await fs.readdir(path.join(workspaceRoot(), 'users')).catch(() => [] as string[])
  if (accounts.length !== 1) return
  const legacy = await fs.readdir(legacyProjectsDir(), { withFileTypes: true }).catch(() => [])
  for (const entry of legacy) {
    if (!entry.isDirectory()) continue
    const target = path.join(dir, entry.name)
    if (await fs.stat(target).catch(() => null)) continue
    await fs.rename(path.join(legacyProjectsDir(), entry.name), target).catch(() => {})
  }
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
  await fs.mkdir(workspaceRoot(), { recursive: true })
  if (process.env.BULLET_SMOKE) await fs.mkdir(legacyProjectsDir(), { recursive: true })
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
