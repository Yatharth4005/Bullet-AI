import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { AgentSession, MissingCredentialsError } from '../src/main/agent.ts'
import { LlmApiError, LlmConnectionError, type Completion, type LlmClient, type StreamHandlers, type ToolCall } from '../src/main/llm.ts'
import type { AgentEvent } from '../src/shared/types.ts'

/**
 * These tests drive the real agent loop against a scripted stand-in for the
 * OpenAI-compatible client, so the loop's handling of tools, finish reasons and
 * errors is exercised without network access or an API key.
 */

type Emit =
  | ['text', string]
  | ['toolStart', ToolCall]
  | ['toolArgs', ToolCall, string]

interface Scripted {
  emits?: Emit[]
  completion?: Partial<Completion>
  throws?: unknown
}

function fakeClient(script: Scripted[]) {
  const requests: Record<string, any>[] = []
  const client = {
    async stream(body: Record<string, any>, handlers: StreamHandlers): Promise<Completion> {
      // Snapshot: the loop keeps appending to the same messages array.
      requests.push(JSON.parse(JSON.stringify(body)))
      const step = script.shift()
      assert.ok(step, 'the agent made more requests than the script expected')
      for (const e of step.emits ?? []) {
        if (e[0] === 'text') handlers.onText?.(e[1])
        else if (e[0] === 'toolStart') handlers.onToolStart?.(e[1])
        else handlers.onToolArgs?.(e[1], e[2])
      }
      if (step.throws) throw step.throws
      return { content: '', toolCalls: [], finishReason: 'stop', ...step.completion }
    },
  }
  return { client: client as unknown as LlmClient, requests }
}

const call = (id: string, name: string, args: unknown, extra?: unknown): ToolCall => ({
  id,
  type: 'function',
  function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
  ...(extra ? { extra_content: extra } : {}),
})

let dir = ''
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bullet-agent-'))
})
after(async () => {
  await fs.rm(dir, { recursive: true, force: true })
})

async function session(name: string, script: Scripted[], createClient?: () => Promise<LlmClient>) {
  const projectDir = path.join(dir, name)
  await fs.mkdir(path.join(projectDir, 'src'), { recursive: true })
  const { client, requests } = fakeClient(script)
  const events: AgentEvent[] = []
  let turnStarts = 0
  const agent = new AgentSession({
    projectId: name,
    projectDir,
    systemPrompt: 'SYSTEM',
    createClient: createClient ?? (async () => client),
    model: () => 'gemini-2.5-flash',
    providerName: () => 'Google Gemini',
    emit: (e) => events.push(JSON.parse(JSON.stringify(e)) as AgentEvent),
    onTurnStart: () => turnStarts++,
    tools: {
      projectDir,
      listTags: () => [],
      setSimulatedTags: async () => 'ok',
      checkApp: async () => [],
      onFilesChanged: () => events.push({ type: 'files', projectId: name }),
    },
  })
  return { agent, requests, events, projectDir, turnStarts: () => turnStarts }
}

test('a turn streams text, runs tools, feeds results back and finishes', async () => {
  const write = call('tc_1', 'write_file', { path: 'src/Hello.tsx', content: 'export const hello = 1\n' }, { google: { thought_signature: 'sig' } })
  const s = await session('happy', [
    {
      emits: [
        ['text', 'Adding the file.'],
        ['toolStart', write],
        ['toolArgs', write, '{"path":"src/Hello.tsx"'],
      ],
      completion: { content: 'Adding the file.', toolCalls: [write], finishReason: 'tool_calls' },
    },
    { emits: [['text', 'Done — the file is in place.']], completion: { content: 'Done — the file is in place.' } },
  ])

  await s.agent.send('  add a hello file  ')

  assert.equal(await fs.readFile(path.join(s.projectDir, 'src/Hello.tsx'), 'utf8'), 'export const hello = 1\n')
  assert.equal(s.requests.length, 2)
  assert.equal(s.turnStarts(), 1)

  const first = s.requests[0]!
  assert.equal(first.model, 'gemini-2.5-flash')
  assert.equal(first.tools.length, 8)
  assert.deepEqual(first.messages, [
    { role: 'system', content: 'SYSTEM' },
    { role: 'user', content: 'add a hello file' },
  ])

  const second = s.requests[1]!.messages
  assert.equal(second.length, 4)
  assert.equal(second[2].role, 'assistant')
  assert.deepEqual(second[2].tool_calls[0].extra_content, { google: { thought_signature: 'sig' } }, 'thought signatures are passed back unchanged')
  assert.deepEqual(second[3], { role: 'tool', tool_call_id: 'tc_1', content: 'Wrote src/Hello.tsx (23 characters).' })

  const [user, assistant] = s.agent.transcript
  assert.equal(user?.role, 'user')
  assert.deepEqual(assistant?.blocks, [
    { type: 'text', text: 'Adding the file.' },
    { type: 'tool', id: 'tc_1', name: 'write_file', label: 'Writing src/Hello.tsx', status: 'done' },
    { type: 'text', text: 'Done — the file is in place.' },
  ])
  assert.equal(assistant?.error, undefined)
  assert.equal(s.agent.busy, false)
  assert.equal(s.events.at(-1)?.type, 'done')
  assert.ok(s.events.some((e) => e.type === 'files'))
  const labels = s.events.filter((e) => e.type === 'tool').map((e) => (e.type === 'tool' ? `${e.block.label}:${e.block.status}` : ''))
  assert.deepEqual(labels, ['Writing a file:running', 'Writing src/Hello.tsx:running', 'Writing src/Hello.tsx:done'])

  const saved = JSON.parse(await fs.readFile(path.join(s.projectDir, '.bullet/chat.json'), 'utf8'))
  assert.equal(saved.format, 2)
  assert.equal(saved.messages.length, 4, 'the system prompt is not saved')
  assert.equal(saved.transcript.length, 2)
})

test('a failing, invalid or unparseable tool call becomes an error result and the loop continues', async () => {
  const calls = [
    call('a', 'read_file', { path: '../outside.txt' }),
    call('b', 'write_file', { path: 'src/x.ts' }),
    call('c', 'write_file', '{"path": "src/y.ts", "content": '),
  ]
  const s = await session('toolerror', [
    { emits: calls.map((c) => ['toolStart', c] as Emit), completion: { toolCalls: calls, finishReason: 'tool_calls' } },
    { completion: { content: 'Could not do that.' } },
  ])
  await s.agent.send('read something outside')
  const results = s.requests[1]!.messages.slice(3)
  assert.equal(results.length, 3, 'every tool call gets a tool message')
  assert.match(results[0].content, /^Error: .*outside the project/)
  assert.match(results[1].content, /^Error: Invalid input for write_file/)
  assert.match(results[2].content, /not valid JSON/)
  const tools = s.agent.transcript[1]!.blocks.filter((b) => b.type === 'tool')
  assert.deepEqual(tools.map((b) => b.type === 'tool' && b.status), ['error', 'error', 'error'])
  assert.equal(s.agent.transcript[1]!.error, undefined)
})

test('a tool call cut off at the length limit is never executed', async () => {
  const cut = call('t', 'write_file', { path: 'src/Cut.tsx', content: 'half a fi' })
  const s = await session('truncated', [
    { emits: [['toolStart', cut]], completion: { toolCalls: [cut], finishReason: 'length' } },
  ])
  await s.agent.send('write a huge file')
  await assert.rejects(fs.stat(path.join(s.projectDir, 'src/Cut.tsx')))
  assert.equal(s.agent.transcript[1]!.error?.kind, 'truncated')
  assert.equal(s.requests.length, 1)
  const tool = s.agent.transcript[1]!.blocks.find((b) => b.type === 'tool')
  assert.equal(tool?.type === 'tool' && tool.status, 'error', 'the spinner is settled')
  // The history must stay sendable: no dangling tool call without a result.
  const saved = JSON.parse(await fs.readFile(path.join(s.projectDir, '.bullet/chat.json'), 'utf8'))
  assert.deepEqual(saved.messages, [{ role: 'user', content: 'write a huge file' }])
})

test('refusals and API failures are reported in plain language', async () => {
  let s = await session('refusal', [{ completion: { finishReason: 'content_filter' } }])
  await s.agent.send('x')
  assert.equal(s.agent.transcript[1]!.error?.kind, 'refusal')

  s = await session('auth', [{ throws: new LlmApiError(400, 'API key not valid. Please pass a valid API key.') }])
  await s.agent.send('x')
  assert.equal(s.agent.transcript[1]!.error?.kind, 'auth')
  assert.match(s.agent.transcript[1]!.error!.message, /Google Gemini/)
  assert.equal(s.requests.length, 1, 'auth errors are not retried')

  const limited = () => ({ throws: new LlmApiError(429, 'quota exceeded', 0.001) })
  s = await session('rate', [limited(), limited(), limited(), limited()])
  await s.agent.send('x')
  assert.equal(s.agent.transcript[1]!.error?.kind, 'rate_limit')
  assert.equal(s.requests.length, 4, 'rate limits are retried three times before giving up')

  s = await session('nokey', [], async () => {
    throw new MissingCredentialsError('Google Gemini')
  })
  await s.agent.send('x')
  assert.equal(s.agent.transcript[1]!.error?.kind, 'auth')
  assert.match(s.agent.transcript[1]!.error!.message, /Settings/)
  assert.equal(s.agent.busy, false)
})

test('a rate limit or dropped connection re-issues the request instead of failing the turn', async () => {
  const s = await session('retry', [
    { emits: [['text', 'partial']], throws: new LlmConnectionError('socket hang up') },
    { throws: new LlmApiError(429, 'slow down', 0.001) },
    { emits: [['text', 'All good.']], completion: { content: 'All good.' } },
  ])
  await s.agent.send('go')
  assert.equal(s.requests.length, 3)
  assert.deepEqual(s.requests[2]!.messages, s.requests[0]!.messages, 'the retry resends the same history')
  assert.deepEqual(s.agent.transcript[1]!.blocks, [{ type: 'text', text: 'All good.' }], 'text from the failed attempt is discarded')
  assert.equal(s.agent.transcript[1]!.error, undefined)
})

test('a saved conversation is restored and continued', async () => {
  const first = await session('resume', [{ completion: { content: 'One.' } }])
  await first.agent.send('first')
  const second = await session('resume', [{ completion: { content: 'Two.' } }])
  await second.agent.load()
  assert.equal(second.agent.transcript.length, 2)
  await second.agent.send('second')
  assert.deepEqual(
    second.requests[0]!.messages.map((m: { role: string }) => m.role),
    ['system', 'user', 'assistant', 'user'],
  )
  await second.agent.clear()
  assert.equal(second.agent.transcript.length, 0)
})

test('a history saved by the Claude version is shown but not sent to the model', async () => {
  const projectDir = path.join(dir, 'legacy')
  await fs.mkdir(path.join(projectDir, '.bullet'), { recursive: true })
  const transcript = [{ id: 'u', role: 'user', blocks: [{ type: 'text', text: 'old' }] }]
  await fs.writeFile(
    path.join(projectDir, '.bullet/chat.json'),
    JSON.stringify({ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id: 'x', name: 'list_files', input: {} }] }], transcript }),
  )
  const s = await session('legacy', [{ completion: { content: 'Hi.' } }])
  await s.agent.load()
  assert.equal(s.agent.transcript.length, 1)
  await s.agent.send('new')
  assert.deepEqual(s.requests[0]!.messages, [
    { role: 'system', content: 'SYSTEM' },
    { role: 'user', content: 'new' },
  ])
})
