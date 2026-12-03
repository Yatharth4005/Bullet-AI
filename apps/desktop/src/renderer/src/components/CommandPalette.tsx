import {
  Code2,
  CornerDownLeft,
  Database,
  ExternalLink,
  FolderOpen,
  Home,
  LayoutTemplate,
  MonitorPlay,
  Radio,
  RotateCw,
  Search,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cn, modKey } from '../lib/utils.ts'
import { useStore } from '../store.ts'
import { Kbd } from './ui/kbd.tsx'

interface Command {
  id: string
  group: string
  label: string
  hint?: string
  icon: LucideIcon
  shortcut?: string[]
  run(): void
}

/** Ctrl/⌘ + K launcher: jump to any project, template or action without leaving the keyboard. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) {
  const s = useStore()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
    }
  }, [open])

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = []
    if (s.project) {
      const url = s.project.previewUrl
      list.push(
        { id: 'tab-preview', group: 'Workspace', label: 'Show preview', icon: MonitorPlay, shortcut: [modKey, '1'], run: () => s.setTab('preview') },
        { id: 'tab-code', group: 'Workspace', label: 'Show code', icon: Code2, shortcut: [modKey, '2'], run: () => s.setTab('code') },
        { id: 'tab-data', group: 'Workspace', label: 'Show data sources', icon: Database, shortcut: [modKey, '3'], run: () => s.setTab('data') },
        { id: 'reload', group: 'Workspace', label: 'Reload preview', icon: RotateCw, run: () => { s.setTab('preview'); s.reloadPreview() } },
        { id: 'browser', group: 'Workspace', label: 'Open preview in browser', icon: ExternalLink, run: () => void window.bullet.shell.openExternal(url) },
        { id: 'publish', group: 'Workspace', label: s.project.publish ? 'Sharing settings' : 'Publish to network', icon: Radio, run: () => s.openPublish(true) },
        { id: 'home', group: 'Workspace', label: 'Back to all projects', icon: Home, run: () => void s.goHome() },
      )
    }
    list.push({ id: 'settings', group: 'App', label: 'Settings', icon: Settings, shortcut: [modKey, ','], run: () => s.openSettings(true) })
    for (const p of s.projects) {
      if (p.id === s.project?.manifest.id) continue
      list.push({ id: `p-${p.id}`, group: 'Projects', label: p.name, hint: 'Open', icon: FolderOpen, run: () => void s.openProject(p.id) })
    }
    for (const t of s.templates) {
      list.push({
        id: `t-${t.id}`,
        group: 'New from template',
        label: t.name,
        hint: 'Create',
        icon: LayoutTemplate,
        run: () => void s.createAndOpen({ name: t.name, templateId: t.id }),
      })
    }
    return list
  }, [s])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter((c) => `${c.label} ${c.group}`.toLowerCase().includes(q))
  }, [commands, query])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (c: Command | undefined) => {
    if (!c) return
    onOpenChange(false)
    c.run()
  }

  let lastGroup = ''
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[12vh] left-1/2 z-50 w-[min(560px,calc(100vw-48px))] -translate-x-1/2 overflow-hidden rounded-[8px] border border-input bg-popover shadow-[0_16px_40px_rgb(0_0_0/0.45)]"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((i) => Math.min(results.length - 1, i + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(results[active])
            }
          }}
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="flex items-center gap-2.5 border-b border-border px-4">
            <Search className="size-4 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects, templates and actions…"
              aria-label="Search commands"
              className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <Kbd keys={['Esc']} />
          </div>
          <div ref={listRef} className="max-h-[min(380px,55vh)] overflow-y-auto p-1.5" role="listbox">
            {results.length === 0 && <div className="px-3 py-8 text-center text-sm text-muted-foreground">No matches</div>}
            {results.map((c, i) => {
              const header = c.group !== lastGroup ? c.group : null
              lastGroup = c.group
              return (
                <div key={c.id}>
                  {header && <div className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-muted-foreground">{header}</div>}
                  <button
                    data-index={i}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={() => run(c)}
                    className={cn(
                      'flex h-9 w-full items-center gap-2.5 rounded-[4px] px-2.5 text-left text-[13px] text-foreground/85',
                      i === active && 'bg-accent text-foreground',
                    )}
                  >
                    <c.icon className="size-4 text-muted-foreground" />
                    <span className="flex-1 truncate">{c.label}</span>
                    {c.shortcut ? (
                      <Kbd keys={c.shortcut} />
                    ) : (
                      i === active && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          {c.hint}
                          <CornerDownLeft className="size-3" />
                        </span>
                      )
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
