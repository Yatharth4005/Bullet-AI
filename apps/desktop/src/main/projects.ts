import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { ProjectManifest, ProjectSummary, SourceConfig, TemplateInfo } from '../shared/types.ts'
import { projectDir, projectsDir, templatesDir } from './paths.ts'
import { MANIFEST_FILE, readManifest, writeManifest } from './projectFiles.ts'

interface TemplateFile {
  name: string
  description: string
  category: 'plant' | 'app'
  order?: number
  highlights?: string[]
  sources?: SourceConfig[]
}

async function readTemplate(id: string): Promise<TemplateFile> {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`Unknown template: ${id}`)
  const raw = await fs.readFile(path.join(templatesDir(), id, 'template.json'), 'utf8')
  return JSON.parse(raw) as TemplateFile
}

export async function listTemplates(): Promise<TemplateInfo[]> {
  const dirs = await fs.readdir(templatesDir(), { withFileTypes: true }).catch(() => [])
  const found: (TemplateInfo & { order: number })[] = []
  for (const d of dirs) {
    if (!d.isDirectory()) continue
    try {
      const t = await readTemplate(d.name)
      const png = await fs.readFile(path.join(templatesDir(), d.name, 'preview.png')).catch(() => null)
      found.push({
        id: d.name,
        name: t.name,
        description: t.description,
        category: t.category,
        highlights: t.highlights ?? [],
        preview: png ? `data:image/png;base64,${png.toString('base64')}` : undefined,
        order: t.order ?? 100,
      })
    } catch {
      // a folder without a valid template.json is not a template
    }
  }
  return found.sort((a, b) => a.order - b.order).map(({ order: _order, ...t }) => t)
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
  return slug || 'project'
}

async function uniqueId(name: string): Promise<string> {
  const base = slugify(name)
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`
    const exists = await fs.stat(path.join(projectsDir(), id)).catch(() => null)
    if (!exists) return id
  }
}

export async function createProject(input: { name: string; templateId: string }): Promise<ProjectManifest> {
  const name = input.name.trim().slice(0, 80) || 'Untitled project'
  const template = await readTemplate(input.templateId)
  const id = await uniqueId(name)
  const dir = projectDir(id)
  await fs.cp(path.join(templatesDir(), input.templateId, 'files'), dir, { recursive: true, errorOnExist: true })
  // Every project also gets the shared shadcn/ui kit (src/components/ui, src/lib/utils.ts).
  // A template's own copy of a file wins. `_shared` has no template.json, so it never lists as a template.
  await fs
    .cp(path.join(templatesDir(), '_shared', 'files'), dir, { recursive: true, force: false, errorOnExist: false })
    .catch(() => {})
  const now = new Date().toISOString()
  const manifest: ProjectManifest = {
    id,
    name,
    description: template.description,
    template: input.templateId,
    createdAt: now,
    updatedAt: now,
    sources: template.sources ?? [],
  }
  await writeManifest(dir, manifest)
  return manifest
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const dirs = await fs.readdir(projectsDir(), { withFileTypes: true }).catch(() => [])
  const out: ProjectSummary[] = []
  for (const d of dirs) {
    if (!d.isDirectory()) continue
    const dir = path.join(projectsDir(), d.name)
    try {
      const m = await readManifest(dir)
      out.push({ id: d.name, name: m.name, description: m.description, template: m.template, updatedAt: m.updatedAt, path: dir })
    } catch {
      // not a Bullet project
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function renameProject(id: string, name: string): Promise<ProjectManifest> {
  const dir = projectDir(id)
  const manifest = await readManifest(dir)
  manifest.name = name.trim().slice(0, 80) || manifest.name
  await writeManifest(dir, manifest)
  return manifest
}

export async function deleteProject(id: string): Promise<void> {
  const dir = projectDir(id)
  // Only ever remove a folder that is recognisably a Bullet project.
  await fs.access(path.join(dir, MANIFEST_FILE))
  await fs.rm(dir, { recursive: true, force: true })
}
