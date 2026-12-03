import { FolderOpen, LayoutDashboard, LoaderCircle, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ProjectSummary, TemplateInfo } from '../../../shared/types.ts'
import { Button } from '../components/ui/button.tsx'
import { Tooltip } from '../components/ui/tooltip.tsx'
import { useStore } from '../store.ts'

const EXAMPLES = [
  'Boiler house overview: steam pressure, drum level, feedwater temperature and active alarms for two boilers',
  'Compressed air dashboard for three compressors with discharge pressure, power draw and running hours',
  'Packaging line OEE with availability, performance, quality and a downtime reasons breakdown',
  'Shift handover log where operators add notes, tag equipment and mark items resolved',
]

/** Turn the first words of a request into a project name. */
function nameFromPrompt(prompt: string): string {
  const words = prompt
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .join(' ')
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Untitled project'
}

function relativeTime(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString()
}

function TemplateTile({ template, disabled, onPick }: { template: TemplateInfo; disabled: boolean; onPick(): void }) {
  return (
    <button
      disabled={disabled}
      onClick={onPick}
      className="group flex flex-col text-left outline-none disabled:opacity-50"
    >
      <div className="aspect-[16/10] overflow-hidden rounded-[6px] border border-border bg-background transition-colors group-hover:border-[#55555a] group-focus-visible:border-primary">
        {template.preview ? (
          <img src={template.preview} alt="" className="size-full object-cover object-top-left" />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <LayoutDashboard className="size-5" />
          </div>
        )}
      </div>
      <h3 className="mt-2.5 text-[13px] font-medium">{template.name}</h3>
      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{template.description}</p>
    </button>
  )
}

function ProjectRow({ project, templateName }: { project: ProjectSummary; templateName: string }) {
  const openProject = useStore((s) => s.openProject)
  const removeProject = useStore((s) => s.removeProject)
  const [confirming, setConfirming] = useState(false)

  if (confirming) {
    return (
      <li className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <span className="min-w-0 flex-1 truncate text-[13px]">Delete {project.name} and its files?</span>
        <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
          Keep
        </Button>
        <Button size="sm" variant="destructive" onClick={() => void removeProject(project.id)}>
          Delete
        </Button>
      </li>
    )
  }

  return (
    <li className="group relative flex items-center gap-2 border-b border-border px-3 py-2.5 hover:bg-card">
      <button className="absolute inset-0 outline-none focus-visible:bg-card" aria-label={`Open ${project.name}`} onClick={() => void openProject(project.id)} />
      <div className="pointer-events-none relative min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{project.name}</div>
        <div className="truncate text-xs text-muted-foreground">{templateName}</div>
      </div>
      <span className="pointer-events-none relative text-xs text-muted-foreground tabular-nums group-hover:hidden group-focus-within:hidden">
        {relativeTime(project.updatedAt)}
      </span>
      <div className="relative hidden items-center group-hover:flex group-focus-within:flex">
        <Tooltip label="Show in folder">
          <Button size="icon-sm" variant="ghost" aria-label={`Show ${project.name} in folder`} onClick={() => void window.bullet.projects.reveal(project.id)}>
            <FolderOpen />
          </Button>
        </Tooltip>
        <Tooltip label="Delete">
          <Button size="icon-sm" variant="ghost" aria-label={`Delete ${project.name}`} onClick={() => setConfirming(true)}>
            <Trash2 />
          </Button>
        </Tooltip>
      </div>
    </li>
  )
}

export function Home() {
  const templates = useStore((s) => s.templates)
  const projects = useStore((s) => s.projects)
  const createAndOpen = useStore((s) => s.createAndOpen)
  const [prompt, setPrompt] = useState('')
  const [creating, setCreating] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const blank = templates.find((t) => t.id === 'blank') ?? templates[0]
  const gallery = templates.filter((t) => t.id !== 'blank')
  const templateNames = new Map(templates.map((t) => [t.id, t.name]))

  useEffect(() => inputRef.current?.focus(), [])
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(260, Math.max(96, el.scrollHeight))}px`
  }, [prompt])

  const build = async () => {
    const text = prompt.trim()
    if (!text || !blank || creating) return
    setCreating(true)
    await createAndOpen({ name: nameFromPrompt(text), templateId: blank.id, prompt: text })
    setCreating(false)
  }

  const pick = async (template: TemplateInfo) => {
    if (creating) return
    setCreating(true)
    await createAndOpen({ name: template.name, templateId: template.id })
    setCreating(false)
  }

  return (
    <main className="home flex min-h-0 flex-1 bg-card">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[760px] px-10 pt-12 pb-16">
          <h1 className="text-xl font-semibold">New project</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Describe the screen in your own words and with your own equipment names. Bullet builds it on simulated data until you connect yours.
          </p>

          <div className="mt-6 rounded-[6px] border border-input bg-background focus-within:border-primary">
            <textarea
              ref={inputRef}
              value={prompt}
              rows={4}
              placeholder="Chiller load, cooling tower temperatures and compressed air pressure, with an alarm when anything leaves its range"
              aria-label="Describe what to build"
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void build()
                }
              }}
              className="block w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm leading-relaxed outline-none placeholder:text-muted-foreground/80"
            />
            <div className="flex items-center gap-3 px-3.5 pt-1 pb-3">
              <span className="flex-1 text-xs text-muted-foreground">Enter to build, Shift+Enter for a new line</span>
              <Button disabled={!prompt.trim() || creating} onClick={() => void build()}>
                {creating && <LoaderCircle className="animate-spin" />}
                {creating ? 'Creating' : 'Build'}
              </Button>
            </div>
          </div>

          <h2 className="mt-8 text-xs font-medium text-muted-foreground">Examples</h2>
          <ul className="mt-2 border-t border-border">
            {EXAMPLES.map((e) => (
              <li key={e}>
                <button
                  onClick={() => {
                    setPrompt(e)
                    inputRef.current?.focus()
                  }}
                  className="w-full border-b border-border py-2 text-left text-[13px] text-ink-2 transition-colors hover:text-foreground"
                >
                  {e}
                </button>
              </li>
            ))}
          </ul>

          <h2 className="mt-12 text-[13px] font-semibold">Templates</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Ready-made screens running on simulated plant data.</p>
          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-6 xl:grid-cols-3">
            {gallery.map((t) => (
              <TemplateTile key={t.id} template={t} disabled={creating} onPick={() => void pick(t)} />
            ))}
          </div>
        </div>
      </div>

      <aside className="flex w-[300px] flex-none flex-col border-l border-border bg-sidebar" aria-label="Recent projects">
        <h2 className="flex h-11 flex-none items-center justify-between border-b border-border px-3 text-[13px] font-semibold">
          Recent
          {projects.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{projects.length}</span>}
        </h2>
        {projects.length === 0 ? (
          <p className="px-3 py-4 text-xs leading-relaxed text-muted-foreground">Projects you create appear here.</p>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {projects.map((p) => (
              <ProjectRow key={p.id} project={p} templateName={templateNames.get(p.template) ?? 'Custom'} />
            ))}
          </ul>
        )}
      </aside>
    </main>
  )
}
