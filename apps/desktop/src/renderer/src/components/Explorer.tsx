import { ChevronDown, ChevronRight, File, FileCode2, FileJson, Folder, Hash, Palette } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { FileEntry } from '../../../shared/types.ts'
import { cn } from '../lib/utils.ts'
import { useStore } from '../store.ts'
import { useUi } from '../ui.ts'

interface Node {
  name: string
  path: string
  children?: Node[]
}

/** Folders first, then files, both alphabetical. */
function buildTree(files: FileEntry[]): Node[] {
  const root: Node = { name: '', path: '', children: [] }
  for (const f of files) {
    const parts = f.path.split('/')
    let dir = root
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join('/')
      if (i === parts.length - 1) {
        dir.children!.push({ name: part, path })
        return
      }
      let next = dir.children!.find((c) => c.children && c.name === part)
      if (!next) {
        next = { name: part, path, children: [] }
        dir.children!.push(next)
      }
      dir = next
    })
  }
  const sort = (nodes: Node[]): Node[] =>
    nodes
      .sort((a, b) => Number(!a.children) - Number(!b.children) || a.name.localeCompare(b.name))
      .map((n) => (n.children ? { ...n, children: sort(n.children) } : n))
  return sort(root.children!)
}

export function FileIcon({ name, className }: { name: string; className?: string }) {
  const cls = cn('size-3.5 flex-none', className)
  if (/\.(tsx|jsx)$/.test(name)) return <FileCode2 className={cn(cls, 'text-[#6fb3f2]')} />
  if (/\.(ts|js|mjs)$/.test(name)) return <FileCode2 className={cn(cls, 'text-[#e5c07b]')} />
  if (/\.css$/.test(name)) return <Palette className={cn(cls, 'text-[#c678dd]')} />
  if (/\.json$/.test(name)) return <FileJson className={cn(cls, 'text-[#98c379]')} />
  if (/\.html$/.test(name)) return <Hash className={cn(cls, 'text-[#e06c75]')} />
  return <File className={cn(cls, 'text-muted-foreground')} />
}

function TreeRow({ node, depth, current, onOpen }: { node: Node; depth: number; current: string | null; onOpen(path: string): void }) {
  const [open, setOpen] = useState(depth < 2)
  const pad = { paddingLeft: 8 + depth * 14 }
  if (node.children) {
    return (
      <li>
        <button className="flex h-[26px] w-full items-center gap-1 rounded-[5px] pr-2 text-left text-[13px] text-foreground/90 hover:bg-accent" style={pad} onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? <ChevronDown className="size-3 flex-none text-muted-foreground" /> : <ChevronRight className="size-3 flex-none text-muted-foreground" />}
          <Folder className="size-3.5 flex-none fill-[#6f8df8]/25 text-[#7d97f9]" />
          <span className="truncate">{node.name}</span>
        </button>
        {open && (
          <ul>
            {node.children.map((c) => (
              <TreeRow key={c.path} node={c} depth={depth + 1} current={current} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </li>
    )
  }
  const selected = node.path === current
  return (
    <li>
      <button
        className={cn(
          'flex h-[26px] w-full items-center gap-1.5 rounded-[5px] pr-2 text-left text-[13px] text-foreground/85 hover:bg-accent',
          selected && 'bg-selection text-foreground hover:bg-selection',
        )}
        style={{ paddingLeft: pad.paddingLeft + 16 }}
        aria-current={selected}
        title={node.path}
        onClick={() => onOpen(node.path)}
      >
        <FileIcon name={node.name} />
        <span className="truncate">{node.name}</span>
      </button>
    </li>
  )
}

/** Project navigator: the files of the open project, as a tree. Picking one opens it in the Code tab. */
export function Explorer() {
  const id = useStore((s) => s.project!.manifest.id)
  const name = useStore((s) => s.project!.manifest.name)
  const filesVersion = useStore((s) => s.filesVersion)
  const setTab = useStore((s) => s.setTab)
  const tab = useStore((s) => s.tab)
  const openFile = useUi((s) => s.openFile)
  const setOpenFile = useUi((s) => s.setOpenFile)
  const [files, setFiles] = useState<FileEntry[]>([])
  const [filter, setFilter] = useState('')

  useEffect(() => {
    let cancelled = false
    void window.bullet.files.list(id).then((list) => {
      if (!cancelled) setFiles(list.filter((f) => f.path !== 'bullet.json'))
    })
    return () => {
      cancelled = true
    }
  }, [id, filesVersion])

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return buildTree(q ? files.filter((f) => f.path.toLowerCase().includes(q)) : files)
  }, [files, filter])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 flex-none items-center px-3 text-[11px] font-semibold tracking-wide text-muted-foreground">EXPLORER</div>
      <div className="flex items-center gap-1.5 px-3 pb-1.5 text-[13px] font-medium">
        <ChevronDown className="size-3 text-muted-foreground" />
        <span className="truncate">{name}</span>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2" aria-label="Project files">
        {shown.map((n) => (
          <TreeRow
            key={n.path}
            node={n}
            depth={0}
            current={tab === 'code' ? openFile : null}
            onOpen={(path) => {
              setOpenFile(path)
              setTab('code')
            }}
          />
        ))}
      </ul>
      <div className="flex-none border-t border-border p-2">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter"
          aria-label="Filter files"
          className="h-7 w-full rounded-[6px] border border-border bg-background px-2.5 text-xs outline-none placeholder:text-muted-foreground focus:border-primary"
        />
      </div>
    </div>
  )
}
