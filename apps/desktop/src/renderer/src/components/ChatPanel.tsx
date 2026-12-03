import { AlertTriangle, ArrowUp, Check, ChevronRight, Eraser, FileText, ImageIcon, KeyRound, LoaderCircle, Paperclip, Square, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import Markdown from 'react-markdown'
import { providerInfo, type ChatBlock, type ChatMessage } from '../../../shared/types.ts'
import { ACCEPT, MAX_ATTACHMENTS, readAttachment, type PendingAttachment } from '../lib/attachments.ts'
import { cn } from '../lib/utils.ts'
import { useStore } from '../store.ts'
import { Button } from './ui/button.tsx'
import { Tooltip } from './ui/tooltip.tsx'

const PLANT_STARTERS = [
  'Add a trend chart for the most important signal over the last 30 minutes',
  'Add an alarm list with sensible limits for the values on this screen',
  'Make this readable from across the room on a control-room wall screen',
]
const APP_STARTERS = [
  'Add a search box that filters what is on this screen',
  'Add a summary row at the top with the key counts',
  'Build a dashboard for my compressors with simulated data to start',
]

function StepIcon({ status }: { status: 'running' | 'done' | 'error' }) {
  if (status === 'running') return <LoaderCircle className="size-3 animate-spin text-primary" />
  if (status === 'done') return <Check className="size-3 text-ok" />
  return <X className="size-3 text-destructive" />
}

/** Group consecutive tool blocks so they render as one compact list of steps. */
type TextBlock = Extract<ChatBlock, { type: 'text' }>
type ToolBlock = Extract<ChatBlock, { type: 'tool' }>

function groupBlocks(blocks: ChatBlock[]): (TextBlock | ToolBlock[])[] {
  const out: (TextBlock | ToolBlock[])[] = []
  for (const b of blocks) {
    const last = out[out.length - 1]
    if (b.type === 'tool') {
      if (Array.isArray(last)) last.push(b)
      else out.push([b])
    } else if (b.type === 'text' && b.text.trim()) {
      out.push(b)
    }
  }
  return out
}

/** Tool steps, collapsed to the latest two once a run is finished and long. */
function Steps({ steps }: { steps: ToolBlock[] }) {
  const running = steps.some((s) => s.status === 'running')
  const [open, setOpen] = useState(false)
  const expanded = open || running || steps.length <= 3
  const shown = expanded ? steps : steps.slice(-2)
  return (
    <div className="border-l-2 border-border py-0.5 pl-2.5">
      {!expanded && (
        <button className="flex h-5 w-full items-center gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground" onClick={() => setOpen(true)}>
          <ChevronRight className="size-3" />
          {steps.length - shown.length} more steps
        </button>
      )}
      {shown.map((step) => (
        <div key={step.id} className={cn('flex min-h-[22px] items-center gap-2 text-[12px] text-muted-foreground', step.status === 'running' && 'text-foreground')}>
          <StepIcon status={step.status} />
          <span className="truncate">{step.label}</span>
        </div>
      ))}
    </div>
  )
}

function AssistantMessage({ message, live }: { message: ChatMessage; live: boolean }) {
  const openSettings = useStore((s) => s.openSettings)
  const keySource = useStore((s) => s.settings?.keySource)
  const groups = groupBlocks(message.blocks)
  const last = message.blocks[message.blocks.length - 1]
  const waiting = live && (!last || (last.type === 'tool' && last.status !== 'running'))
  return (
    <div className="mb-5 flex flex-col gap-1.5 [overflow-wrap:anywhere]">
      <div className="text-[11px] font-medium text-muted-foreground">Bullet</div>
      <div className="flex min-w-0 flex-col gap-2">
        {groups.map((g, i) =>
          Array.isArray(g) ? (
            <Steps key={i} steps={g} />
          ) : (
            <div key={i} className="md text-[13px] leading-relaxed">
              <Markdown>{g.text}</Markdown>
            </div>
          ),
        )}
        {waiting && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <LoaderCircle className="size-3 animate-spin" />
            Working
          </span>
        )}
        {message.error && (
          <div className="flex items-start gap-2 rounded-[5px] border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px]" role="alert">
            <AlertTriangle className="mt-0.5 size-3.5 flex-none text-destructive" />
            <div className="flex-1">{message.error.message}</div>
            {message.error.kind === 'auth' && (
              <Button size="sm" variant="secondary" onClick={() => openSettings(true)}>
                Open Settings
              </Button>
            )}
            {message.error.kind === 'rate_limit' && keySource === 'builtin' && (
              <Button size="sm" variant="secondary" onClick={() => openSettings(true)} title="The built-in key is shared by everyone using Bullet AI. Your own key has its own limits.">
                Use my own key
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

type AttachmentBlock = Extract<ChatBlock, { type: 'attachment' }>

/** Files sent with a message, shown above its text. */
function SentAttachments({ blocks }: { blocks: AttachmentBlock[] }) {
  if (blocks.length === 0) return null
  return (
    <div className="mb-1.5 flex flex-wrap justify-end gap-1">
      {blocks.map((b, i) => (
        <span key={i} className="flex h-6 max-w-[200px] items-center gap-1.5 rounded-[4px] border border-border bg-background px-2 text-[11.5px] text-muted-foreground">
          {b.kind === 'image' ? <ImageIcon className="size-3 flex-none" /> : <FileText className="size-3 flex-none" />}
          <span className="truncate">{b.name}</span>
        </span>
      ))}
    </div>
  )
}

/** Attachments waiting in the composer. */
function PendingChips({ items, onRemove }: { items: PendingAttachment[]; onRemove(id: string): void }) {
  return (
    <div className="flex flex-wrap gap-1.5 px-2 pt-2">
      {items.map((a) =>
        a.kind === 'image' ? (
          <div key={a.id} className="group relative size-14 overflow-hidden rounded-[4px] border border-input bg-muted" title={a.name}>
            <img src={a.preview} alt={a.name} className="size-full object-cover" />
            <button
              type="button"
              onClick={() => onRemove(a.id)}
              aria-label={`Remove ${a.name}`}
              className="absolute top-0.5 right-0.5 flex size-5 items-center justify-center rounded-[3px] bg-black/70 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            >
              <X className="size-3" />
            </button>
          </div>
        ) : (
          <div key={a.id} className="flex h-8 max-w-[200px] items-center gap-1.5 rounded-[4px] border border-input bg-muted pr-1 pl-2 text-[12px]" title={a.name}>
            <FileText className="size-3.5 flex-none text-muted-foreground" />
            <span className="truncate">{a.name}</span>
            <button
              type="button"
              onClick={() => onRemove(a.id)}
              aria-label={`Remove ${a.name}`}
              className="flex size-5 flex-none items-center justify-center rounded-[3px] text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          </div>
        ),
      )}
    </div>
  )
}

export function ChatPanel() {
  const chat = useStore((s) => s.chat)
  const busy = useStore((s) => s.busy)
  const send = useStore((s) => s.send)
  const stop = useStore((s) => s.stop)
  const clearChat = useStore((s) => s.clearChat)
  const keySource = useStore((s) => s.settings?.keySource)
  const providerName = useStore((s) => providerInfo(s.settings?.provider).name)
  const hasData = useStore((s) => (s.project?.manifest.sources.length ?? 0) > 0)
  const starters = hasData ? PLANT_STARTERS : APP_STARTERS
  const openSettings = useStore((s) => s.openSettings)
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<PendingAttachment[]>([])
  const [attachError, setAttachError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const pinned = useRef(true)

  // Follow new output only while the reader is already at the bottom.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [chat])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(180, el.scrollHeight)}px`
  }, [draft])

  const addFiles = async (files: File[], pasted = false) => {
    if (files.length === 0) return
    setAttachError(null)
    const room = MAX_ATTACHMENTS - attachments.length
    if (room <= 0) {
      setAttachError(`Attach at most ${MAX_ATTACHMENTS} files to one message.`)
      return
    }
    const results = await Promise.allSettled(files.slice(0, room).map((f) => readAttachment(f, pasted)))
    const added = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (added.length) setAttachments((prev) => [...prev, ...added].slice(0, MAX_ATTACHMENTS))
    if (failed) setAttachError(failed.reason instanceof Error ? failed.reason.message : String(failed.reason))
    else if (files.length > room) setAttachError(`Only ${MAX_ATTACHMENTS} files can go with one message.`)
    inputRef.current?.focus()
  }

  // Ctrl+V with an image (a snipped screenshot, a copied picture) attaches it; plain text pastes as usual.
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files]
    if (files.length === 0) return
    e.preventDefault()
    void addFiles(files, true)
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    void addFiles([...e.dataTransfer.files])
  }

  const submit = (text = draft, files = attachments) => {
    if ((!text.trim() && files.length === 0) || busy) return
    pinned.current = true
    setDraft('')
    setAttachments([])
    setAttachError(null)
    void send(text, files)
  }

  return (
    <aside className="flex min-h-0 flex-1 flex-col" aria-label="Chat with the builder">
      <div
        className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-2"
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
      >
        {chat.length === 0 ? (
          <div className="pt-2">
            <h3 className="text-sm font-semibold">What should change?</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">Describe it the way you would to a colleague. The preview updates as Bullet works.</p>
            <ul className="mt-4 border-t border-border">
              {starters.map((s) => (
                <li key={s}>
                  <button
                    disabled={busy}
                    onClick={() => submit(s, [])}
                    className="w-full border-b border-border py-2 text-left text-[13px] text-ink-2 transition-colors hover:text-foreground disabled:opacity-50"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          chat.map((m, i) =>
            m.role === 'user' ? (
              <div key={m.id} className="mb-5 flex flex-col items-end">
                <SentAttachments blocks={m.blocks.filter((b): b is AttachmentBlock => b.type === 'attachment')} />
                {m.blocks.some((b) => b.type === 'text') && (
                  <div className="max-w-[88%] rounded-[6px] bg-secondary px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {m.blocks.map((b) => (b.type === 'text' ? b.text : '')).join('')}
                  </div>
                )}
              </div>
            ) : (
              <AssistantMessage key={m.id} message={m} live={busy && i === chat.length - 1} />
            ),
          )
        )}
      </div>

      {keySource === 'none' && (
        <div className="mx-3 mb-1 flex items-center gap-2.5 rounded-[5px] border border-input px-3 py-2 text-[12.5px]">
          <KeyRound className="size-3.5 flex-none text-primary" />
          <span className="flex-1">Add a free {providerName} API key to start building with AI.</span>
          <Button size="sm" onClick={() => openSettings(true)}>
            Add key
          </Button>
        </div>
      )}

      <div
        className={cn('m-3 mt-2 rounded-[6px] border border-input bg-background focus-within:border-primary', dragging && 'border-dashed border-primary')}
        onDragOver={(e) => {
          if (![...e.dataTransfer.types].includes('Files')) return
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={onDrop}
      >
        {attachments.length > 0 && <PendingChips items={attachments} onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))} />}
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          placeholder={busy ? 'Bullet is working…' : attachments.length ? 'Say what to do with the attachment…' : 'Describe a change, or paste a screenshot…'}
          aria-label="Message"
          onChange={(e) => setDraft(e.target.value)}
          onPaste={onPaste}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
          className="block max-h-[180px] w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
        />
        <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
          <div className="flex items-center gap-0.5">
            <Tooltip label="Attach images or files. You can also paste a screenshot with Ctrl+V." side="top">
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={busy || attachments.length >= MAX_ATTACHMENTS}
                onClick={() => fileRef.current?.click()}
                aria-label="Attach images or files"
              >
                <Paperclip />
              </Button>
            </Tooltip>
            <Tooltip label="Start a new conversation. Your project files are kept." side="top">
              <Button variant="ghost" size="sm" disabled={busy || chat.length === 0} onClick={() => void clearChat()}>
                <Eraser />
                New chat
              </Button>
            </Tooltip>
          </div>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              void addFiles([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
          {busy ? (
            <Button size="sm" variant="secondary" onClick={() => void stop()}>
              <Square className="size-2.5 fill-current" />
              Stop
            </Button>
          ) : (
            <Button size="icon-sm" disabled={!draft.trim() && attachments.length === 0} onClick={() => submit()} aria-label="Send">
              <ArrowUp className="size-4" />
            </Button>
          )}
        </div>
      </div>
      {attachError && (
        <p className="mx-3 -mt-1.5 mb-2 text-[12px] text-destructive" role="alert">
          {attachError}
        </p>
      )}
    </aside>
  )
}
