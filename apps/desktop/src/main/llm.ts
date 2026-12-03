/**
 * A minimal streaming client for the OpenAI-compatible Chat Completions API.
 * Google Gemini, Groq, OpenRouter and xAI all serve this API, so one client
 * covers every provider in `PROVIDERS` — no vendor SDK needed.
 */

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
  /** Provider-specific extras (Gemini puts its thought signature here); must be sent back unchanged. */
  extra_content?: unknown
}

/** Parts of a user message: text, and images as data URLs (OpenAI-compatible vision input). */
export type UserContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

export type ChatMessageParam =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | UserContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface FunctionTool {
  type: 'function'
  function: { name: string; description: string; parameters?: Record<string, unknown> }
}

export interface Completion {
  content: string
  toolCalls: ToolCall[]
  /** 'stop' | 'tool_calls' | 'length' | 'content_filter' | … — normalised to lower case. */
  finishReason: string
}

export interface StreamHandlers {
  onText?(delta: string): void
  /** A new tool call started streaming. */
  onToolStart?(call: ToolCall): void
  /** More argument text arrived for a tool call. `args` is everything so far. */
  onToolArgs?(call: ToolCall, args: string): void
}

export class LlmApiError extends Error {
  status: number
  /** From a Retry-After header, when the provider sent one. */
  retryAfterSec?: number
  constructor(status: number, message: string, retryAfterSec?: number) {
    super(message)
    this.status = status
    this.retryAfterSec = retryAfterSec
  }
}

export class LlmConnectionError extends Error {}

/** Node's fetch reports only "fetch failed"; the useful part (DNS, reset, timeout) is on `cause`. */
export function describeNetworkError(err: unknown): string {
  if (!(err instanceof Error)) return String(err)
  const cause = (err as { cause?: { code?: string; message?: string } }).cause
  const detail = cause?.code ?? cause?.message
  return detail && detail !== err.message ? `${err.message}: ${detail}` : err.message
}

export interface LlmClientOptions {
  baseUrl: string
  apiKey: string
  /** Extra headers, e.g. OpenRouter's attribution headers. */
  headers?: Record<string, string>
}

export class LlmClient {
  private opts: LlmClientOptions
  constructor(opts: LlmClientOptions) {
    this.opts = opts
  }

  private headers(): Record<string, string> {
    return {
      'content-type': 'application/json',
      authorization: `Bearer ${this.opts.apiKey}`,
      ...this.opts.headers,
    }
  }

  async listModels(signal?: AbortSignal): Promise<string[]> {
    const res = await this.request(`${this.opts.baseUrl}/models`, { method: 'GET', headers: this.headers(), signal })
    const body = (await res.json()) as { data?: { id: string }[] }
    // Gemini returns ids as "models/gemini-…"; the chat endpoint accepts the bare name.
    return (body.data ?? []).map((m) => m.id.replace(/^models\//, '')).sort()
  }

  async stream(
    body: { model: string; messages: ChatMessageParam[]; tools?: FunctionTool[]; max_tokens?: number },
    handlers: StreamHandlers,
    signal?: AbortSignal,
  ): Promise<Completion> {
    const res = await this.request(`${this.opts.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ ...body, stream: true }),
      signal,
    })
    if (!res.body) throw new LlmConnectionError('The response had no body.')

    let content = ''
    let finishReason = ''
    const calls: ToolCall[] = []
    /** Maps a stream `index` to the call it belongs to. */
    const byIndex = new Map<number, ToolCall>()

    const handleChunk = (chunk: StreamChunk) => {
      if (chunk.error) throw new LlmApiError(Number(chunk.error.code) || 500, chunk.error.message ?? 'Stream error')
      for (const choice of chunk.choices ?? []) {
        const delta = choice.delta ?? {}
        if (typeof delta.content === 'string' && delta.content) {
          content += delta.content
          handlers.onText?.(delta.content)
        }
        for (const tc of delta.tool_calls ?? []) {
          let call = tc.index !== undefined ? byIndex.get(tc.index) : calls[calls.length - 1]
          // Some providers (Gemini) send every parallel call complete, with a fresh id
          // but a repeated or missing index — a new id always means a new call.
          if (!call || (tc.id && call.id && tc.id !== call.id)) {
            call = {
              id: tc.id || `call_${calls.length}_${Date.now().toString(36)}`,
              type: 'function',
              function: { name: tc.function?.name ?? '', arguments: '' },
            }
            calls.push(call)
            if (tc.index !== undefined) byIndex.set(tc.index, call)
            handlers.onToolStart?.(call)
          } else if (tc.function?.name && !call.function.name) {
            call.function.name = tc.function.name
          }
          if (tc.extra_content !== undefined) call.extra_content = tc.extra_content
          if (tc.function?.arguments) {
            call.function.arguments += tc.function.arguments
            handlers.onToolArgs?.(call, call.function.arguments)
          }
        }
        if (choice.finish_reason) finishReason = String(choice.finish_reason).toLowerCase()
      }
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let newline: number
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim()
          buffer = buffer.slice(newline + 1)
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (!data || data === '[DONE]') continue
          let chunk: StreamChunk
          try {
            chunk = JSON.parse(data) as StreamChunk
          } catch {
            continue
          }
          handleChunk(chunk)
        }
      }
    } catch (err) {
      if (err instanceof LlmApiError || signal?.aborted) throw err
      throw new LlmConnectionError(err instanceof Error ? err.message : String(err))
    }

    if (!finishReason) finishReason = calls.length ? 'tool_calls' : 'stop'
    return { content, toolCalls: calls.filter((c) => c.function.name), finishReason }
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    let res: Response
    try {
      res = await fetch(url, init)
    } catch (err) {
      if (init.signal?.aborted) throw err
      throw new LlmConnectionError(describeNetworkError(err))
    }
    if (!res.ok) {
      const retryAfter = Number(res.headers.get('retry-after'))
      throw new LlmApiError(res.status, await errorMessage(res), Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined)
    }
    return res
  }
}

interface StreamChunk {
  choices?: {
    delta?: {
      content?: string | null
      tool_calls?: {
        index?: number
        id?: string
        function?: { name?: string; arguments?: string }
        extra_content?: unknown
      }[]
    }
    finish_reason?: string | null
  }[]
  error?: { code?: number | string; message?: string }
}

async function errorMessage(res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  try {
    const body = JSON.parse(text) as unknown
    // OpenAI-style { error: { message } }; Gemini sometimes wraps it in an array.
    const first = Array.isArray(body) ? body[0] : body
    const message = (first as { error?: { message?: string } })?.error?.message
    if (message) return message
  } catch {
    // not JSON
  }
  return text.slice(0, 500) || res.statusText || `HTTP ${res.status}`
}

/**
 * Reduce a JSON Schema to the subset every provider accepts. Gemini in particular
 * rejects `oneOf`, `const`, `exclusiveMinimum` and `additionalProperties` in tool
 * parameters. Tool inputs are validated with zod afterwards, so nothing is lost.
 */
export function portableSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(portableSchema)
  if (!schema || typeof schema !== 'object') return schema
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    switch (key) {
      case '$schema':
      case 'additionalProperties':
        break
      case 'oneOf':
        out.anyOf = portableSchema(value)
        break
      case 'const':
        out.enum = [value]
        break
      case 'exclusiveMinimum':
        out.minimum ??= value
        break
      case 'exclusiveMaximum':
        out.maximum ??= value
        break
      case 'properties': {
        const props: Record<string, unknown> = {}
        for (const [name, prop] of Object.entries(value as Record<string, unknown>)) props[name] = portableSchema(prop)
        out.properties = props
        break
      }
      default:
        out[key] = portableSchema(value)
    }
  }
  return out
}
