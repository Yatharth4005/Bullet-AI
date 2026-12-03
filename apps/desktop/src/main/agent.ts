import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { AgentErrorKind, AgentEvent, ChatAttachment, ChatBlock, ChatMessage } from '../shared/types.ts'
import { DEFAULT_ATTACHMENT_PROMPT, userContent, withoutImages } from './attachments.ts'
import { runTool, toolDefinitions, toolLabel, type ToolContext } from './agentTools.ts'
import { LlmApiError, LlmConnectionError, type ChatMessageParam, type Completion, type LlmClient, type ToolCall } from './llm.ts'

type ToolBlock = Extract<ChatBlock, { type: 'tool' }>

/** Upper bound on model round-trips in one user turn, as a runaway guard. */
const MAX_ITERATIONS = 60
const CHAT_FILE = path.join('.bullet', 'chat.json')
/** Bumped when the saved message format changes; older histories are not sent to the model. */
const CHAT_FORMAT = 2
/** Free tiers hit per-minute limits often; wait and retry this many times before giving up. */
const RATE_LIMIT_RETRIES = 3

export interface AgentDeps {
  projectId: string
  projectDir: string
  systemPrompt: string
  /** Called per turn so a key, provider or model changed in Settings takes effect immediately. */
  createClient(): Promise<LlmClient>
  model(): string
  /** Shown in error messages, e.g. "Google Gemini". */
  providerName(): string
  tools: ToolContext
  emit(event: AgentEvent): void
  /** Called once at the start of each turn, before any edits. */
  onTurnStart(): void
}

interface SavedChat {
  format?: number
  messages: ChatMessageParam[]
  transcript: ChatMessage[]
}

class TurnError extends Error {
  kind: AgentErrorKind
  constructor(kind: AgentErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

/** One project's conversation with the builder agent: history, the tool loop, and persistence. */
export class AgentSession {
  /** Exactly what is sent to the API after the system prompt. Append-only within a conversation. */
  private messages: ChatMessageParam[] = []
  /** What the chat panel shows. */
  transcript: ChatMessage[] = []
  busy = false
  private abort: AbortController | null = null
  private deps: AgentDeps

  constructor(deps: AgentDeps) {
    this.deps = deps
  }

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(path.join(this.deps.projectDir, CHAT_FILE), 'utf8')
      const saved = JSON.parse(raw) as SavedChat
      // A history saved by the Claude version uses another message format; keep showing
      // it, but start the model's context fresh — the project files carry the real state.
      this.messages = saved.format === CHAT_FORMAT ? (saved.messages ?? []) : []
      this.transcript = saved.transcript ?? []
    } catch {
      // no saved conversation yet
    }
  }

  private async save(): Promise<void> {
    const file = path.join(this.deps.projectDir, CHAT_FILE)
    await fs.mkdir(path.dirname(file), { recursive: true })
    const data: SavedChat = { format: CHAT_FORMAT, messages: this.messages, transcript: this.transcript }
    await fs.writeFile(file, JSON.stringify(data), 'utf8')
  }

  async clear(): Promise<void> {
    if (this.busy) this.stop()
    this.messages = []
    this.transcript = []
    await this.save()
  }

  stop(): void {
    this.abort?.abort()
  }

  async send(text: string, attachments: ChatAttachment[] = []): Promise<void> {
    const typed = text.trim()
    const prompt = typed || (attachments.length ? DEFAULT_ATTACHMENT_PROMPT : '')
    if (!prompt || this.busy) return
    this.busy = true
    const abort = new AbortController()
    this.abort = abort
    const { projectId, emit } = this.deps

    const blocks: ChatBlock[] = attachments.map((a) => ({ type: 'attachment', name: a.name, kind: a.kind }))
    if (typed) blocks.push({ type: 'text', text: typed })
    const user: ChatMessage = { id: randomUUID(), role: 'user', blocks }
    const assistant: ChatMessage = { id: randomUUID(), role: 'assistant', blocks: [] }
    this.transcript.push(user, assistant)
    emit({ type: 'message', projectId, message: user })
    emit({ type: 'message', projectId, message: assistant })
    // Earlier images become a short note; only this message carries its pictures.
    for (const m of this.messages) if (m.role === 'user' && typeof m.content !== 'string') m.content = withoutImages(m.content)
    this.messages.push({ role: 'user', content: userContent(prompt, attachments) })

    try {
      this.deps.onTurnStart()
      await this.loop(assistant, abort.signal)
    } catch (err) {
      const error = classify(err, abort.signal.aborted, this.deps.providerName())
      if (error) {
        assistant.error = error
        emit({ type: 'error', projectId, messageId: assistant.id, error })
      }
    } finally {
      // A stop can land while a tool chip is still spinning — settle it.
      for (const b of assistant.blocks) {
        if (b.type === 'tool' && b.status === 'running') {
          b.status = 'error'
          emit({ type: 'tool', projectId, messageId: assistant.id, block: b })
        }
      }
      this.busy = false
      this.abort = null
      await this.save().catch(() => {})
      emit({ type: 'done', projectId })
    }
  }

  /** One model request, streamed into the chat. Retries rate limits and dropped connections. */
  private async request(client: LlmClient, assistant: ChatMessage, signal: AbortSignal): Promise<Completion> {
    const { projectId, emit } = this.deps
    let connectionRetries = 0
    let rateLimitRetries = 0
    for (;;) {
      const textStart = assistant.blocks.length
      const blockFor = new Map<ToolCall, ToolBlock>()
      try {
        return await client.stream(
          {
            model: this.deps.model(),
            messages: [{ role: 'system', content: this.deps.systemPrompt }, ...this.messages],
            tools: toolDefinitions(),
          },
          {
            onText: (delta) => {
              const last = assistant.blocks[assistant.blocks.length - 1]
              if (last?.type === 'text') last.text += delta
              else assistant.blocks.push({ type: 'text', text: delta })
              emit({ type: 'text', projectId, messageId: assistant.id, delta })
            },
            onToolStart: (call) => {
              const block: ToolBlock = {
                type: 'tool',
                id: call.id,
                name: call.function.name,
                label: toolLabel(call.function.name, {}),
                status: 'running',
              }
              blockFor.set(call, block)
              assistant.blocks.push(block)
              emit({ type: 'tool', projectId, messageId: assistant.id, block })
            },
            onToolArgs: (call, args) => {
              const block = blockFor.get(call)
              if (!block) return
              block.name = call.function.name
              const label = toolLabel(call.function.name, partialArgs(args))
              if (label !== block.label) {
                block.label = label
                emit({ type: 'tool', projectId, messageId: assistant.id, block })
              }
            },
          },
          signal,
        )
      } catch (err) {
        if (signal.aborted) throw err
        const rateLimited = err instanceof LlmApiError && (err.status === 429 || err.status === 503)
        const dropped = err instanceof LlmConnectionError
        if (!(rateLimited && rateLimitRetries < RATE_LIMIT_RETRIES) && !(dropped && connectionRetries < 2)) throw err
        // Re-issue the same request: drop what this attempt streamed into the chat.
        assistant.blocks.length = textStart
        emit({ type: 'message', projectId, message: assistant })
        if (rateLimited) {
          const waitSec = (err as LlmApiError).retryAfterSec ?? 10 * 2 ** rateLimitRetries
          rateLimitRetries++
          await sleep(Math.min(waitSec, 60) * 1000, signal)
        } else {
          connectionRetries++
        }
      }
    }
  }

  private async loop(assistant: ChatMessage, signal: AbortSignal): Promise<void> {
    const { projectId, emit } = this.deps
    const client = await this.deps.createClient()

    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
      const completion = await this.request(client, assistant, signal)

      if (completion.finishReason === 'content_filter' || completion.finishReason === 'safety') {
        throw new TurnError('refusal', 'The model declined this request. Try describing what you need differently.')
      }

      const toolCalls = completion.toolCalls
      if (completion.finishReason === 'length' && toolCalls.length) {
        // The cut-off arguments may still parse as a valid (truncated) object — never run them.
        throw new TurnError('truncated', 'The response was cut off before it finished. Ask for the change in smaller steps.')
      }

      this.messages.push(
        toolCalls.length
          ? { role: 'assistant', content: completion.content || null, tool_calls: toolCalls }
          : { role: 'assistant', content: completion.content },
      )

      if (!toolCalls.length) {
        if (completion.finishReason === 'length') {
          throw new TurnError('truncated', 'The reply was cut off because it got too long.')
        }
        return
      }

      // Run tools in order — file edits depend on each other — and always answer
      // every tool call, even after a stop, so the saved history stays valid.
      for (const call of toolCalls) {
        const block = assistant.blocks.find((b): b is ToolBlock => b.type === 'tool' && b.id === call.id)
        const outcome = await this.runCall(call, signal)
        this.messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: outcome.isError ? `Error: ${outcome.content}` : outcome.content,
        })
        if (block) {
          block.status = outcome.isError ? 'error' : 'done'
          block.name = call.function.name
          block.label = toolLabel(call.function.name, outcome.input)
          emit({ type: 'tool', projectId, messageId: assistant.id, block })
        }
      }
      if (signal.aborted) return
    }
    throw new TurnError('other', 'Stopped after a very long run of steps. Send a message to continue.')
  }

  private async runCall(call: ToolCall, signal: AbortSignal): Promise<{ content: string; isError: boolean; input: unknown }> {
    if (signal.aborted) return { content: 'Stopped by the user before this ran.', isError: true, input: {} }
    let input: unknown
    try {
      input = call.function.arguments.trim() ? JSON.parse(call.function.arguments) : {}
    } catch {
      return {
        content: `The arguments for ${call.function.name} were not valid JSON. Send the call again with a valid JSON object.`,
        isError: true,
        input: {},
      }
    }
    const outcome = await runTool(call.function.name, input, this.deps.tools)
    return { ...outcome, input }
  }
}

/** Best-effort read of a still-streaming JSON object, enough to label the tool chip. */
function partialArgs(args: string): Record<string, unknown> {
  try {
    return JSON.parse(args) as Record<string, unknown>
  } catch {
    const match = /"path"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(args)
    return match ? { path: match[1] } : {}
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** Map a failure to what the user should be told. Returns null for a deliberate stop. */
function classify(err: unknown, aborted: boolean, provider: string): { kind: AgentErrorKind; message: string } | null {
  if (err instanceof TurnError) return { kind: err.kind, message: err.message }
  if (aborted) return null
  if (err instanceof MissingCredentialsError) return { kind: 'auth', message: err.message }
  if (err instanceof LlmApiError) {
    const keyRejected =
      err.status === 401 || err.status === 403 || (err.status === 400 && /api[ _-]?key/i.test(err.message))
    if (keyRejected) {
      return { kind: 'auth', message: `The ${provider} API key was not accepted. Check it in Settings. (${err.message})` }
    }
    if (err.status === 429) {
      return {
        kind: 'rate_limit',
        message: `The ${provider} rate limit or free quota was reached. Wait a minute and send your message again, or pick another model in Settings. (${err.message})`,
      }
    }
    if (err.status === 404) {
      return { kind: 'other', message: `${provider} does not offer this model. Pick another one in Settings. (${err.message})` }
    }
    return { kind: 'other', message: `${provider} returned an error (${err.status}): ${err.message}` }
  }
  if (err instanceof LlmConnectionError) {
    return { kind: 'network', message: `Could not reach ${provider} after three attempts. Check the internet connection and try again. (${err.message})` }
  }
  return { kind: 'other', message: err instanceof Error ? err.message : String(err) }
}

export class MissingCredentialsError extends Error {
  constructor(provider: string) {
    super(`Add a ${provider} API key in Settings to start building.`)
  }
}
