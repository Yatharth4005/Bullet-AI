import { AlertTriangle, ArrowUp, Check, ChevronRight, Eraser, KeyRound, LoaderCircle, Square, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { providerInfo, type ChatBlock, type ChatMessage } from '../../../shared/types.ts'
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
    } else if (b.text.trim()) {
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

  const submit = (text = draft) => {
    if (!text.trim() || busy) return
    pinned.current = true
    setDraft('')
    void send(text)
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
                    onClick={() => submit(s)}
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
              <div key={m.id} className="mb-5 flex justify-end">
                <div className="max-w-[88%] rounded-[6px] bg-secondary px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {m.blocks.map((b) => (b.type === 'text' ? b.text : '')).join('')}
                </div>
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

      <div className="m-3 mt-2 rounded-[6px] border border-input bg-background focus-within:border-primary">
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          placeholder={busy ? 'Bullet is working…' : 'Describe a change…'}
          aria-label="Message"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
          className="block max-h-[180px] w-full resize-none bg-transparent px-3 pt-2.5 pb-1 text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
        />
        <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
          <Tooltip label="Start a new conversation. Your project files are kept." side="top">
            <Button variant="ghost" size="sm" disabled={busy || chat.length === 0} onClick={() => void clearChat()}>
              <Eraser />
              New chat
            </Button>
          </Tooltip>
          {busy ? (
            <Button size="sm" variant="secondary" onClick={() => void stop()}>
              <Square className="size-2.5 fill-current" />
              Stop
            </Button>
          ) : (
            <Button size="icon-sm" disabled={!draft.trim()} onClick={() => submit()} aria-label="Send">
              <ArrowUp className="size-4" />
            </Button>
          )}
        </div>
      </div>
    </aside>
  )
}
