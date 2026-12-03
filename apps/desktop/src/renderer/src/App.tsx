import { ChevronLeft, ChevronRight, LoaderCircle, Radio, Search, Settings as SettingsIcon, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { AccountMenu } from './components/AccountMenu.tsx'
import { StatusBar } from './components/Chrome.tsx'
import { CommandPalette } from './components/CommandPalette.tsx'
import { Logo } from './components/Logo.tsx'
import { PublishDialog } from './components/PublishDialog.tsx'
import { SettingsDialog } from './components/SettingsDialog.tsx'
import { Button } from './components/ui/button.tsx'
import { Kbd } from './components/ui/kbd.tsx'
import { Tooltip, TooltipProvider } from './components/ui/tooltip.tsx'
import { useTerminals } from './lib/terminals.ts'
import { modKey } from './lib/utils.ts'
import { Home } from './pages/Home.tsx'
import { SignIn } from './pages/SignIn.tsx'
import { Workspace } from './pages/Workspace.tsx'
import { useStore, type Tab } from './store.ts'
import { useUi } from './ui.ts'

const TAB_ORDER: Tab[] = ['preview', 'code', 'data']

function ProjectName() {
  const name = useStore((s) => s.project?.manifest.name ?? '')
  const rename = useStore((s) => s.renameProject)
  const [draft, setDraft] = useState(name)
  useEffect(() => setDraft(name), [name])
  return (
    <input
      className="no-drag h-6 max-w-[240px] min-w-[60px] truncate rounded-[5px] border border-transparent bg-transparent px-1.5 text-[13px] font-semibold outline-none hover:border-border focus:border-input focus:bg-background"
      aria-label="Project name"
      value={draft}
      size={Math.max(6, draft.length)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void rename(draft).catch(() => setDraft(name))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(name)
          e.currentTarget.blur()
        }
      }}
    />
  )
}

/** Centre of the title bar: what the project is doing right now, like an IDE's activity indicator. */
function RunStatus({ onSearch }: { onSearch(): void }) {
  const project = useStore((s) => s.project)
  const busy = useStore((s) => s.busy)
  const templates = useStore((s) => s.templates)
  if (!project) {
    return (
      <button
        onClick={onSearch}
        className="no-drag pointer-events-auto flex h-7 w-[min(420px,40vw)] items-center gap-2 rounded-[7px] border border-border bg-background px-2.5 text-xs text-muted-foreground hover:text-foreground"
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-left">Search projects and templates</span>
        <Kbd keys={[modKey, 'K']} />
      </button>
    )
  }
  const template = templates.find((t) => t.id === project.manifest.template)?.name ?? 'Custom'
  return (
    <button
      onClick={onSearch}
      title="Go to project or action"
      className="no-drag pointer-events-auto flex h-7 w-[min(460px,42vw)] items-center gap-2 rounded-[7px] border border-border bg-background px-3 text-xs"
    >
      <Logo size={14} />
      <span className="truncate font-medium">Bullet AI</span>
      <ChevronRight className="size-3 flex-none text-muted-foreground" />
      <span className="truncate text-muted-foreground">{template} template</span>
      <span className="flex-1" />
      {busy ? (
        <span className="flex flex-none items-center gap-1.5 text-muted-foreground">
          <LoaderCircle className="size-3 animate-spin text-primary" />
          Building
        </span>
      ) : (
        <span className="flex flex-none items-center gap-1.5 text-muted-foreground">
          <span className="size-1.5 rounded-full bg-ok" />
          Preview running
        </span>
      )}
    </button>
  )
}

function TitleBar({ onSearch }: { onSearch(): void }) {
  const project = useStore((s) => s.project)
  const goHome = useStore((s) => s.goHome)
  const openSettings = useStore((s) => s.openSettings)
  const openPublish = useStore((s) => s.openPublish)

  return (
    <header className="drag relative z-10 flex h-[var(--titlebar)] flex-none items-center gap-1.5 border-b border-border bg-sidebar pr-[146px] pl-2.5 select-none">
      {project ? (
        <>
          <Tooltip label="All projects">
            <Button variant="ghost" size="icon-sm" className="no-drag" onClick={() => void goHome()} aria-label="Back to projects">
              <ChevronLeft className="size-4" />
            </Button>
          </Tooltip>
          <ProjectName />
        </>
      ) : (
        <div className="flex items-center gap-2 pl-1 text-[13px] font-semibold">
          <Logo size={18} />
          Bullet AI
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 flex justify-center">
        <RunStatus onSearch={onSearch} />
      </div>

      <div className="flex-1" />
      {project ? (
        <Button size="sm" variant={project.publish ? 'secondary' : 'default'} className="no-drag" onClick={() => openPublish(true)}>
          {project.publish ? <span className="size-1.5 rounded-full bg-ok" /> : <Radio />}
          {project.publish ? 'Shared on network' : 'Publish'}
        </Button>
      ) : (
        <Tooltip label="Settings" shortcut={[modKey, ',']}>
          <Button variant="ghost" size="icon-sm" className="no-drag" onClick={() => openSettings(true)} aria-label="Settings">
            <SettingsIcon />
          </Button>
        </Tooltip>
      )}
      <div className="ml-1.5">
        <AccountMenu />
      </div>
    </header>
  )
}

function Splash({ children, spin = true }: { children: ReactNode; spin?: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
      {spin && <LoaderCircle className="size-4 animate-spin" />}
      {children}
    </div>
  )
}

/** App-wide keyboard shortcuts. The window has no menu bar, so these are the accelerators. */
function useShortcuts(togglePalette: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const s = useStore.getState()
      const ui = useUi.getState()
      const key = e.key.toLowerCase()
      if (key === 'k' && !e.shiftKey) {
        e.preventDefault()
        togglePalette()
      } else if (e.key === ',') {
        e.preventDefault()
        s.openSettings(true)
      } else if (!s.project) {
        return
      } else if (['1', '2', '3'].includes(e.key)) {
        e.preventDefault()
        s.setTab(TAB_ORDER[Number(e.key) - 1]!)
      } else if (e.code === 'Backquote') {
        e.preventDefault()
        if (e.shiftKey) {
          ui.showPanel('terminal')
          void useTerminals.getState().add(s.project.manifest.id)
        } else if (ui.panelOpen && ui.panelTab === 'terminal') {
          ui.togglePanel(false)
        } else {
          ui.showPanel('terminal')
        }
      } else if (key === 'j' && !e.shiftKey) {
        e.preventDefault()
        ui.togglePanel()
      } else if (e.shiftKey && key === 'b') {
        e.preventDefault()
        ui.showSidebar('builder')
      } else if (e.shiftKey && key === 'e') {
        e.preventDefault()
        ui.showSidebar('explorer')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePalette])
}

export function App() {
  const ready = useStore((s) => s.ready)
  const project = useStore((s) => s.project)
  const opening = useStore((s) => s.opening)
  const notice = useStore((s) => s.notice)
  const setNotice = useStore((s) => s.setNotice)
  const init = useStore((s) => s.init)
  const session = useStore((s) => s.session)
  const loadSession = useStore((s) => s.loadSession)
  const userId = session?.user?.id ?? null
  const [failed, setFailed] = useState<string | null>(null)
  const [palette, setPalette] = useState(false)
  // The desktop bridge only exists inside the Bullet AI window. Opened in an
  // ordinary browser tab, this page is just the interface with nothing behind it.
  const inDesktopApp = typeof window.bullet !== 'undefined'

  useEffect(() => {
    if (inDesktopApp) void loadSession()
  }, [loadSession, inDesktopApp])

  // Load the signed-in account's projects; runs again after switching accounts.
  useEffect(() => {
    if (!inDesktopApp || !userId) return
    setFailed(null)
    init().catch((err: unknown) => setFailed(err instanceof Error ? err.message : String(err)))
  }, [init, inDesktopApp, userId])

  const [toggle] = useState(() => () => setPalette((p) => !p))
  useShortcuts(toggle)

  if (!inDesktopApp) {
    return (
      <div className="flex h-full flex-col">
        <header className="flex h-[var(--titlebar)] items-center gap-2 border-b border-border bg-sidebar px-4 text-[13px] font-semibold">
          <Logo size={18} />
          Bullet AI
        </header>
        <Splash spin={false}>
          <div className="max-w-[480px] text-center">
            <h1 className="text-lg font-semibold text-foreground">Bullet AI runs as a desktop app</h1>
            <p className="mt-2 leading-relaxed">
              This browser tab is only the interface's development address, so it cannot reach your projects, data sources or the AI
              builder. Use the Bullet AI window that opened when you ran{' '}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">pnpm dev</code>, or install the app.
            </p>
          </div>
        </Splash>
      </div>
    )
  }

  if (!session?.user) {
    return (
      <div className="flex h-full flex-col">
        <header className="drag flex h-[var(--titlebar)] flex-none items-center gap-2 border-b border-border bg-sidebar pl-4 text-[13px] font-semibold select-none">
          <Logo size={18} />
          Bullet AI
        </header>
        {session ? <SignIn /> : <Splash>Starting</Splash>}
      </div>
    )
  }

  return (
    <TooltipProvider delayDuration={400} skipDelayDuration={200}>
      <div className="flex h-full flex-col">
        <TitleBar onSearch={toggle} />
        {notice && (
          <div className="mx-4 mt-3 flex items-center gap-2.5 rounded-[6px] border border-destructive/35 bg-destructive/10 px-3 py-2 text-[13px]" role="alert">
            <span className="flex-1">{notice}</span>
            <Button variant="ghost" size="icon-sm" onClick={() => setNotice(null)} aria-label="Dismiss">
              <X />
            </Button>
          </div>
        )}
        {failed ? (
          <Splash spin={false}>Bullet AI could not start: {failed}</Splash>
        ) : !ready ? (
          <Splash>Starting</Splash>
        ) : opening ? (
          <Splash>Opening project and starting the live preview</Splash>
        ) : project ? (
          <Workspace />
        ) : (
          <Home />
        )}
        <StatusBar />
        <SettingsDialog />
        <PublishDialog />
        {palette && <CommandPalette open onOpenChange={setPalette} />}
      </div>
    </TooltipProvider>
  )
}
