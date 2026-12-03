/*
 * IDE chrome around the workspace: the activity bar on the far left, the
 * Output panel along the bottom and the status bar under everything.
 */
import { Check, Circle, Files, LoaderCircle, MessageSquareText, PanelBottom, Settings as SettingsIcon, Terminal, Trash2, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { providerInfo, type ChatBlock } from '../../../shared/types.ts'
import { cn, modKey } from '../lib/utils.ts'
import { useStore } from '../store.ts'
import { useUi, type SidebarView } from '../ui.ts'
import { Tooltip } from './ui/tooltip.tsx'

function ActivityButton({ label, shortcut, active, onClick, children }: { label: string; shortcut?: string[]; active?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <Tooltip label={label} shortcut={shortcut} side="right">
      <button
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
        className={cn(
          'relative flex size-10 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-[18px]',
          active && 'bg-accent text-primary hover:text-primary',
        )}
      >
        {children}
      </button>
    </Tooltip>
  )
}

export function ActivityBar() {
  const sidebar = useUi((s) => s.sidebar)
  const sidebarOpen = useUi((s) => s.sidebarOpen)
  const showSidebar = useUi((s) => s.showSidebar)
  const openSettings = useStore((s) => s.openSettings)
  const items: { view: SidebarView; label: string; key: string; icon: typeof Files }[] = [
    { view: 'builder', label: 'Builder', key: 'B', icon: MessageSquareText },
    { view: 'explorer', label: 'Explorer', key: 'E', icon: Files },
  ]
  return (
    <nav className="flex w-12 flex-none flex-col items-center gap-1 border-r border-border bg-sidebar py-2" aria-label="Views">
      {items.map((i) => (
        <ActivityButton key={i.view} label={i.label} shortcut={[modKey, 'Shift', i.key]} active={sidebarOpen && sidebar === i.view} onClick={() => showSidebar(i.view)}>
          <i.icon />
        </ActivityButton>
      ))}
      <div className="flex-1" />
      <ActivityButton label="Settings" shortcut={[modKey, ',']} onClick={() => openSettings(true)}>
        <SettingsIcon />
      </ActivityButton>
    </nav>
  )
}

type ToolBlock = Extract<ChatBlock, { type: 'tool' }>

/** Bottom panel: what the builder did, step by step, and the preview server. */
export function OutputPanel() {
  const chat = useStore((s) => s.chat)
  const busy = useStore((s) => s.busy)
  const url = useStore((s) => s.project!.previewUrl)
  const clearChat = useStore((s) => s.clearChat)
  const togglePanel = useUi((s) => s.togglePanel)
  const [source, setSource] = useState<'builder' | 'preview'>('builder')

  const steps = useMemo(() => chat.flatMap((m) => m.blocks.filter((b): b is ToolBlock => b.type === 'tool')), [chat])

  const sources = [
    { id: 'builder' as const, label: 'Builder', icon: busy ? <LoaderCircle className="size-3.5 animate-spin text-primary" /> : <Terminal className="size-3.5" /> },
    { id: 'preview' as const, label: 'Preview server', icon: <Circle className="size-2.5 fill-ok text-ok" /> },
  ]

  return (
    <section className="flex h-full min-h-0 flex-col border-t border-border bg-sidebar" aria-label="Output">
      <div className="flex h-9 flex-none items-center gap-1 border-b border-border px-2">
        <span className="rounded-[5px] bg-accent px-2.5 py-1 text-xs font-medium">Output</span>
        <div className="flex-1" />
        {source === 'builder' && steps.length > 0 && (
          <Tooltip label="Clear the conversation and its log">
            <button className="flex size-7 items-center justify-center rounded-[5px] text-muted-foreground hover:bg-accent hover:text-foreground" disabled={busy} onClick={() => void clearChat()} aria-label="Clear log">
              <Trash2 className="size-3.5" />
            </button>
          </Tooltip>
        )}
        <Tooltip label="Hide panel" shortcut={[modKey, 'J']}>
          <button className="flex size-7 items-center justify-center rounded-[5px] text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => togglePanel(false)} aria-label="Hide panel">
            <X className="size-3.5" />
          </button>
        </Tooltip>
      </div>
      <div className="flex min-h-0 flex-1">
        <ul className="w-48 flex-none border-r border-border p-1.5">
          {sources.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => setSource(s.id)}
                className={cn('flex h-7 w-full items-center gap-2 rounded-[5px] px-2 text-left text-[13px] text-foreground/85 hover:bg-accent', source === s.id && 'bg-selection text-foreground hover:bg-selection')}
              >
                {s.icon}
                {s.label}
              </button>
            </li>
          ))}
        </ul>
        <div className="min-w-0 flex-1 overflow-y-auto px-4 py-2.5 font-mono text-[12px] leading-[1.7]">
          {source === 'preview' ? (
            <>
              <div>
                <span className="text-ok">ready</span> <span className="text-muted-foreground">-</span> live preview served at <span className="text-[#6fb3f2]">{url}</span>
              </div>
              <div>
                <span className="text-[#c678dd]">info</span> <span className="text-muted-foreground">-</span> reloads on every file change
              </div>
            </>
          ) : steps.length === 0 ? (
            <div className="text-muted-foreground">Steps appear here while Bullet builds.</div>
          ) : (
            steps.map((s) => (
              <div key={s.id} className="flex items-center gap-2">
                {s.status === 'running' ? (
                  <LoaderCircle className="size-3 flex-none animate-spin text-primary" />
                ) : s.status === 'done' ? (
                  <Check className="size-3 flex-none text-ok" />
                ) : (
                  <X className="size-3 flex-none text-destructive" />
                )}
                <span className={cn('truncate', s.status === 'error' && 'text-destructive')}>{s.label}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  )
}

function StatusItem({ children, onClick, title }: { children: ReactNode; onClick?: () => void; title?: string }) {
  const cls = 'flex h-full items-center gap-1.5 px-2 text-[11.5px] text-muted-foreground [&_svg]:size-3'
  return onClick ? (
    <button className={cn(cls, 'hover:bg-accent hover:text-foreground')} onClick={onClick} title={title}>
      {children}
    </button>
  ) : (
    <span className={cls} title={title}>
      {children}
    </span>
  )
}

export function StatusBar() {
  const project = useStore((s) => s.project)
  const busy = useStore((s) => s.busy)
  const settings = useStore((s) => s.settings)
  const openSettings = useStore((s) => s.openSettings)
  const openPublish = useStore((s) => s.openPublish)
  const panelOpen = useUi((s) => s.panelOpen)
  const togglePanel = useUi((s) => s.togglePanel)
  const provider = providerInfo(settings?.provider).name

  return (
    <footer className="flex h-6 flex-none items-center border-t border-border bg-sidebar px-1 select-none">
      {project ? (
        <>
          <StatusItem title="Live preview server">
            {busy ? <LoaderCircle className="animate-spin text-primary" /> : <Circle className="!size-2 fill-ok text-ok" />}
            {busy ? 'Building' : 'Ready'}
          </StatusItem>
          <StatusItem>{project.previewUrl.replace(/^http:\/\//, '').replace(/\/$/, '')}</StatusItem>
          <StatusItem>
            {project.manifest.sources.length} data source{project.manifest.sources.length === 1 ? '' : 's'}
          </StatusItem>
        </>
      ) : (
        <StatusItem>No project open</StatusItem>
      )}
      <div className="flex-1" />
      {project && (
        <StatusItem onClick={() => openPublish(true)} title="Publishing">
          {project.publish ? 'Shared on network' : 'Not published'}
        </StatusItem>
      )}
      <StatusItem onClick={() => openSettings(true)} title="AI provider and model">
        {provider}
        {settings?.model ? ` · ${settings.model}` : ''}
      </StatusItem>
      {project && (
        <StatusItem onClick={() => togglePanel()} title={`Toggle output (${modKey}+J)`}>
          <PanelBottom className={cn(panelOpen && 'text-primary')} />
        </StatusItem>
      )}
    </footer>
  )
}
