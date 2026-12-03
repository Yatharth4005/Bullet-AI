import { Code2, Database, ExternalLink, MonitorPlay, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChatPanel } from '../components/ChatPanel.tsx'
import { ActivityBar, OutputPanel } from '../components/Chrome.tsx'
import { CodePane } from '../components/CodePane.tsx'
import { DataPane } from '../components/DataPane.tsx'
import { Explorer, FileIcon } from '../components/Explorer.tsx'
import { Button } from '../components/ui/button.tsx'
import { Tooltip } from '../components/ui/tooltip.tsx'
import { cn, loadPref, modKey, savePref } from '../lib/utils.ts'
import { useStore, type Tab } from '../store.ts'
import { useUi } from '../ui.ts'

/** Width the preview is laid out at in "Fit" mode: a typical control-room or desktop screen. */
const SCREEN_WIDTH = 1440

function PreviewPane({ hidden }: { hidden: boolean }) {
  const url = useStore((s) => s.project!.previewUrl)
  const version = useStore((s) => s.previewVersion)
  const reload = useStore((s) => s.reloadPreview)
  const [fit, setFit] = useState(true)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const holder = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = holder.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // In Fit mode the page is laid out at full screen width and scaled down to the
  // pane, so what you see is the composition a wall screen will show.
  const scale = fit && size.width > 0 && size.width < SCREEN_WIDTH ? size.width / SCREEN_WIDTH : 1
  const frameStyle =
    scale < 1
      ? { width: SCREEN_WIDTH, height: size.height / scale, transform: `scale(${scale})`, transformOrigin: '0 0' }
      : { width: '100%', height: '100%' }

  // Kept mounted while other tabs are open so the page (and its error reporting) stays alive.
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" style={hidden ? { display: 'none' } : undefined}>
      <div className="flex h-9 flex-none items-center gap-2 border-b border-border bg-card px-3">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{url}</span>
        <div className="flex items-center gap-0.5 rounded-[6px] bg-background p-0.5" role="group" aria-label="Preview size">
          {[
            { on: true, label: `Fit${scale < 1 ? ` ${Math.round(scale * 100)}%` : ''}`, title: `Show the whole screen, laid out ${SCREEN_WIDTH}px wide` },
            { on: false, label: '100%', title: 'Show at actual size' },
          ].map((o) => (
            <button
              key={String(o.on)}
              aria-pressed={fit === o.on}
              title={o.title}
              onClick={() => setFit(o.on)}
              className={cn('h-6 rounded-[4px] px-2 text-[11px] font-medium text-muted-foreground tabular-nums hover:text-foreground', fit === o.on && 'bg-secondary text-foreground')}
            >
              {o.label}
            </button>
          ))}
        </div>
        <Tooltip label="Reload preview">
          <Button variant="ghost" size="icon-sm" onClick={reload} aria-label="Reload preview">
            <RotateCw />
          </Button>
        </Tooltip>
        <Tooltip label="Open in browser">
          <Button variant="ghost" size="icon-sm" onClick={() => void window.bullet.shell.openExternal(url)} aria-label="Open in browser">
            <ExternalLink />
          </Button>
        </Tooltip>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden bg-[#0b0b0b]" ref={holder}>
        <iframe key={version} className="block border-0 bg-[#0b0b0b]" style={frameStyle} src={url} title="Live preview of the project" />
      </div>
    </div>
  )
}

/** Editor tab strip across the top of the main area. */
function EditorTabs() {
  const tab = useStore((s) => s.tab)
  const setTab = useStore((s) => s.setTab)
  const openFile = useUi((s) => s.openFile)
  const fileName = openFile?.split('/').pop()
  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'preview', label: 'Preview', icon: <MonitorPlay className="size-3.5 text-ok" /> },
    { id: 'code', label: fileName ?? 'Code', icon: fileName ? <FileIcon name={fileName} /> : <Code2 className="size-3.5" /> },
    { id: 'data', label: 'Data sources', icon: <Database className="size-3.5 text-[#e5c07b]" /> },
  ]
  return (
    <div className="flex h-9 flex-none items-stretch border-b border-border bg-sidebar" role="tablist" aria-label="Editor">
      {tabs.map((t, i) => (
        <Tooltip key={t.id} label={t.id === 'code' && openFile ? openFile : t.label} shortcut={[modKey, String(i + 1)]}>
          <button
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'relative flex items-center gap-2 border-r border-border px-4 text-[12.5px] text-muted-foreground hover:text-foreground',
              tab === t.id && 'bg-background text-foreground after:absolute after:inset-x-0 after:top-0 after:h-0.5 after:bg-primary',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}

/** A drag handle on a panel edge. `axis` is the direction the edge moves in. */
function Splitter({ axis, value, min, max, reset, invert = false, onChange }: { axis: 'x' | 'y'; value: number; min: number; max: number; reset: number; invert?: boolean; onChange(v: number): void }) {
  const [dragging, setDragging] = useState(false)
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  const x = axis === 'x'
  return (
    <div
      role="separator"
      aria-orientation={x ? 'vertical' : 'horizontal'}
      aria-valuenow={value}
      tabIndex={0}
      className={cn('group relative z-10 flex-none outline-none', x ? '-mx-[3px] w-[7px] cursor-col-resize' : '-my-[3px] h-[7px] cursor-row-resize')}
      onDoubleClick={() => onChange(reset)}
      onKeyDown={(e) => {
        const step = (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 20 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -20 : 0) * (invert ? -1 : 1)
        if (step) onChange(clamp(value + step))
      }}
      onPointerDown={(e) => {
        setDragging(true)
        const start = x ? e.clientX : e.clientY
        const from = value
        const move = (ev: PointerEvent) => {
          const d = (x ? ev.clientX : ev.clientY) - start
          onChange(clamp(from + (invert ? -d : d)))
        }
        const up = () => {
          setDragging(false)
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }}
    >
      <div className={cn('absolute bg-transparent transition-colors group-hover:bg-primary/70 group-focus-visible:bg-primary', x ? 'inset-y-0 left-[3px] w-px' : 'inset-x-0 top-[3px] h-px', dragging && 'bg-primary')} />
      {dragging && <div className={cn('fixed inset-0', x ? 'cursor-col-resize' : 'cursor-row-resize')} />}
    </div>
  )
}

export function Workspace() {
  const tab = useStore((s) => s.tab)
  const sidebar = useUi((s) => s.sidebar)
  const sidebarOpen = useUi((s) => s.sidebarOpen)
  const panelOpen = useUi((s) => s.panelOpen)
  const [sideWidth, setSideWidth] = useState(() => loadPref('chatWidth', 360))
  const [panelHeight, setPanelHeight] = useState(() => loadPref('panelHeight', 220))
  useEffect(() => savePref('chatWidth', sideWidth), [sideWidth])
  useEffect(() => savePref('panelHeight', panelHeight), [panelHeight])

  return (
    <div className="flex min-h-0 flex-1">
      <ActivityBar />
      {sidebarOpen && (
        <>
          <aside className="flex min-h-0 flex-none flex-col border-r border-border bg-sidebar" style={{ width: sideWidth }}>
            {sidebar === 'builder' ? (
              <>
                <div className="flex h-9 flex-none items-center px-4 text-[11px] font-semibold tracking-wide text-muted-foreground">BUILDER</div>
                <ChatPanel />
              </>
            ) : (
              <Explorer />
            )}
          </aside>
          <Splitter axis="x" value={sideWidth} min={260} max={560} reset={360} onChange={setSideWidth} />
        </>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-card">
        <EditorTabs />
        <div className="flex min-h-0 flex-1 flex-col">
          <PreviewPane hidden={tab !== 'preview'} />
          {tab !== 'preview' && <div className="stage flex min-h-0 flex-1 flex-col overflow-hidden">{tab === 'code' ? <CodePane /> : <DataPane />}</div>}
        </div>
        {panelOpen && (
          <>
            <Splitter axis="y" value={panelHeight} min={120} max={480} reset={220} invert onChange={setPanelHeight} />
            <div className="flex-none" style={{ height: panelHeight }}>
              <OutputPanel />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
