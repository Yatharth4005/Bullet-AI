/*
 * IDE chrome around the workspace: the activity bar on the far left, the
 * Output and Terminal panel along the bottom and the status bar under everything.
 */
import { Check, Circle, Files, LoaderCircle, MessageSquareText, PanelBottom, Plus, Settings as SettingsIcon, SquareTerminal, Terminal, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { providerInfo, type ChatBlock } from '../../../shared/types.ts'
import { attachTerminal, useTerminals } from '../lib/terminals.ts'
import { cn, modKey } from '../lib/utils.ts'
import { useStore } from '../store.ts'
import { useUi, type PanelTab, type SidebarView } from '../ui.ts'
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
          active && 'bg-accent text-foreground',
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

function PanelButton({ label, shortcut, onClick, children, disabled }: { label: string; shortcut?: string[]; onClick(): void; children: ReactNode; disabled?: boolean }) {
  return (
    <Tooltip label={label} shortcut={shortcut}>
      <button
        className="flex size-7 items-center justify-center rounded-[5px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
        disabled={disabled}
        onClick={onClick}
        aria-label={label}
      >
        {children}
      </button>
    </Tooltip>
  )
}

/** One shell per tab, running in the project folder. A list appears on the right once there are two. */
function TerminalView() {
  const projectId = useStore((s) => s.project!.manifest.id)
  const tabs = useTerminals((s) => s.tabs)
  const active = useTerminals((s) => s.active)
  const error = useTerminals((s) => s.error)
  const select = useTerminals((s) => s.select)
  const close = useTerminals((s) => s.close)
  const hostRef = useRef<HTMLDivElement>(null)

  // Opening the Terminal tab for the first time starts a shell.
  useEffect(() => {
    const t = useTerminals.getState()
    if (t.tabs.length === 0 && !t.starting) void t.add(projectId)
  }, [projectId])

  useEffect(() => {
    if (!active || !hostRef.current) return
    return attachTerminal(active, hostRef.current)
  }, [active])

  return (
    <div className="flex min-h-0 flex-1">
      <div className="relative min-w-0 flex-1 bg-background py-1.5 pl-3">
        {error && tabs.length === 0 && <div className="py-1 font-mono text-[12px] text-destructive">Could not start a terminal: {error}</div>}
        <div ref={hostRef} className="h-full w-full" />
      </div>
      {tabs.length > 1 && (
        <ul className="w-44 flex-none overflow-y-auto border-l border-border p-1.5" aria-label="Terminals">
          {tabs.map((t) => (
            <li key={t.id} className="group relative">
              <button
                onClick={() => select(t.id)}
                className={cn(
                  'flex h-7 w-full items-center gap-2 rounded-[5px] pr-7 pl-2 text-left text-[12.5px] text-foreground/85 hover:bg-accent',
                  active === t.id && 'bg-selection text-foreground hover:bg-selection',
                )}
              >
                <SquareTerminal className={cn('size-3.5 flex-none', t.exited && 'text-muted-foreground')} />
                <span className={cn('truncate', t.exited && 'text-muted-foreground line-through')}>{t.title}</span>
              </button>
              <button
                onClick={() => close(t.id)}
                aria-label={`Kill ${t.title}`}
                className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-[3px] text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100"
              >
                <Trash2 className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Bottom panel: the builder's log and the preview server (Output), and integrated shells (Terminal). */
export function OutputPanel() {
  const chat = useStore((s) => s.chat)
  const busy = useStore((s) => s.busy)
  const url = useStore((s) => s.project!.previewUrl)
  const projectId = useStore((s) => s.project!.manifest.id)
  const clearChat = useStore((s) => s.clearChat)
  const togglePanel = useUi((s) => s.togglePanel)
  const panelTab = useUi((s) => s.panelTab)
  const showPanel = useUi((s) => s.showPanel)
  const addTerminal = useTerminals((s) => s.add)
  const closeTerminal = useTerminals((s) => s.close)
  const activeTerminal = useTerminals((s) => s.active)
  const [source, setSource] = useState<'builder' | 'preview'>('builder')

  const steps = useMemo(() => chat.flatMap((m) => m.blocks.filter((b): b is ToolBlock => b.type === 'tool')), [chat])

  const sources = [
    { id: 'builder' as const, label: 'Builder', icon: busy ? <LoaderCircle className="size-3.5 animate-spin text-primary" /> : <Terminal className="size-3.5" /> },
    { id: 'preview' as const, label: 'Preview server', icon: <Circle className="size-2.5 fill-ok text-ok" /> },
  ]

  return (
    <section className="flex h-full min-h-0 flex-col border-t border-border bg-sidebar" aria-label="Output">
      <div className="flex h-9 flex-none items-stretch gap-1 border-b border-border px-2" role="tablist" aria-label="Panel">
        {(['output', 'terminal'] as PanelTab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={panelTab === t}
            onClick={() => showPanel(t)}
            className={cn(
              'relative px-2.5 text-[11.5px] font-medium tracking-[0.06em] text-muted-foreground uppercase hover:text-foreground',
              panelTab === t && 'text-foreground after:absolute after:inset-x-2.5 after:bottom-0 after:h-px after:bg-primary',
            )}
          >
            {t}
          </button>
        ))}
        <div className="flex-1" />
        <div className="flex items-center gap-0.5">
          {panelTab === 'output' && source === 'builder' && steps.length > 0 && (
            <PanelButton label="Clear the conversation and its log" disabled={busy} onClick={() => void clearChat()}>
              <Trash2 className="size-3.5" />
            </PanelButton>
          )}
          {panelTab === 'terminal' && (
            <>
              <PanelButton label="New terminal" shortcut={[modKey, 'Shift', '`']} onClick={() => void addTerminal(projectId)}>
                <Plus className="size-3.5" />
              </PanelButton>
              <PanelButton label="Kill terminal" disabled={!activeTerminal} onClick={() => activeTerminal && closeTerminal(activeTerminal)}>
                <Trash2 className="size-3.5" />
              </PanelButton>
            </>
          )}
          <PanelButton label="Hide panel" shortcut={[modKey, 'J']} onClick={() => togglePanel(false)}>
            <X className="size-3.5" />
          </PanelButton>
        </div>
      </div>
      {panelTab === 'terminal' ? (
        <TerminalView />
      ) : (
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
      )}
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
  const panelTab = useUi((s) => s.panelTab)
  const togglePanel = useUi((s) => s.togglePanel)
  const showPanel = useUi((s) => s.showPanel)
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
          <StatusItem
            onClick={() => (panelOpen && panelTab === 'terminal' ? togglePanel(false) : showPanel('terminal'))}
            title={`Terminal (${modKey}+\`)`}
          >
            <SquareTerminal className={cn(panelOpen && panelTab === 'terminal' && 'text-primary')} />
            Terminal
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
        <StatusItem onClick={() => togglePanel()} title={`Toggle panel (${modKey}+J)`}>
          <PanelBottom className={cn(panelOpen && 'text-primary')} />
        </StatusItem>
      )}
    </footer>
  )
}
