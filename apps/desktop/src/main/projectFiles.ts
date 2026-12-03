import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { FileEntry, ProjectManifest } from '../shared/types.ts'

/** Project-relative entries that are never listed, read or written through the app or the agent. */
const HIDDEN = new Set(['.bullet', 'node_modules', 'dist', '.git'])
export const MANIFEST_FILE = 'bullet.json'
const MAX_READ_BYTES = 400_000

export class ProjectPathError extends Error {}

/**
 * Resolve a project-relative path and refuse anything that leaves the project,
 * touches app-managed folders, or reaches outside through a symlink.
 */
export async function resolveInProject(projectDir: string, relative: string): Promise<string> {
  if (typeof relative !== 'string' || !relative.trim()) throw new ProjectPathError('A file path is required.')
  const root = path.resolve(projectDir)
  const target = path.resolve(root, relative.replace(/\\/g, '/'))
  const rel = path.relative(root, target)
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) {
    throw new ProjectPathError(`"${relative}" is outside the project.`)
  }
  const first = rel.split(path.sep)[0]!
  if (HIDDEN.has(first)) throw new ProjectPathError(`"${relative}" is managed by Bullet and cannot be accessed.`)

  // Lexical checks pass — now make sure no existing ancestor is a link pointing elsewhere.
  const realRoot = await fs.realpath(root)
  let probe = target
  for (;;) {
    try {
      const real = await fs.realpath(probe)
      const realRel = path.relative(realRoot, real)
      if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
        throw new ProjectPathError(`"${relative}" resolves outside the project.`)
      }
      break
    } catch (err) {
      if (err instanceof ProjectPathError) throw err
      const parent = path.dirname(probe)
      if (parent === probe) break
      probe = parent
    }
  }
  return target
}

export async function listProjectFiles(projectDir: string): Promise<FileEntry[]> {
  const out: FileEntry[] = []
  const walk = async (dir: string, prefix: string) => {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
    for (const e of entries) {
      if (!prefix && HIDDEN.has(e.name)) continue
      const rel = prefix ? `${prefix}/${e.name}` : e.name
      const full = path.join(dir, e.name)
      if (e.isDirectory()) await walk(full, rel)
      else if (e.isFile()) out.push({ path: rel, size: (await fs.stat(full)).size })
    }
  }
  await walk(projectDir, '')
  return out
}

export async function readProjectFile(projectDir: string, relative: string): Promise<string> {
  const target = await resolveInProject(projectDir, relative)
  const stat = await fs.stat(target).catch(() => null)
  if (!stat?.isFile()) throw new ProjectPathError(`"${relative}" does not exist.`)
  if (stat.size > MAX_READ_BYTES) {
    throw new ProjectPathError(`"${relative}" is too large to open (${Math.round(stat.size / 1024)} KB).`)
  }
  return fs.readFile(target, 'utf8')
}

export async function writeProjectFile(projectDir: string, relative: string, content: string): Promise<void> {
  const target = await resolveInProject(projectDir, relative)
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, content, 'utf8')
}

export async function deleteProjectFile(projectDir: string, relative: string): Promise<void> {
  const target = await resolveInProject(projectDir, relative)
  const stat = await fs.stat(target).catch(() => null)
  if (!stat?.isFile()) throw new ProjectPathError(`"${relative}" does not exist.`)
  await fs.unlink(target)
}

export async function readManifest(projectDir: string): Promise<ProjectManifest> {
  const raw = await fs.readFile(path.join(projectDir, MANIFEST_FILE), 'utf8')
  const manifest = JSON.parse(raw) as ProjectManifest
  manifest.sources ??= []
  return manifest
}

export async function writeManifest(projectDir: string, manifest: ProjectManifest): Promise<void> {
  manifest.updatedAt = new Date().toISOString()
  await fs.writeFile(path.join(projectDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}
