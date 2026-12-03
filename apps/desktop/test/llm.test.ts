import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { LlmApiError, LlmClient, portableSchema } from '../src/main/llm.ts'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

/** Serve `chunks` as an SSE stream, split at awkward byte boundaries. */
function serveSse(chunks: unknown[], capture?: (url: string, init: RequestInit) => void) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    capture?.(url, init)
    const text = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n'
    const bytes = new TextEncoder().encode(text)
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7))
        controller.close()
      },
    })
    return new Response(body, { status: 200 })
  }) as typeof fetch
}

const client = () => new LlmClient({ baseUrl: 'https://example.test/v1', apiKey: 'k' })

test('streams text and assembles tool calls split across chunks', async () => {
  let sent: any
  serveSse(
    [
      { choices: [{ delta: { content: 'Hel' } }] },
      { choices: [{ delta: { content: 'lo' } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_file', arguments: '{"pa' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'th":"a.ts"}' } }] } }] },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
    ],
    (url, init) => (sent = { url, body: JSON.parse(String(init.body)), headers: init.headers }),
  )
  const texts: string[] = []
  const labels: string[] = []
  const result = await client().stream(
    { model: 'm', messages: [{ role: 'user', content: 'hi' }] },
    { onText: (t) => texts.push(t), onToolArgs: (_c, args) => labels.push(args) },
  )
  assert.equal(sent.url, 'https://example.test/v1/chat/completions')
  assert.equal(sent.body.stream, true)
  assert.equal(sent.headers.authorization, 'Bearer k')
  assert.equal(result.content, 'Hello')
  assert.deepEqual(texts, ['Hel', 'lo'])
  assert.equal(result.finishReason, 'tool_calls')
  assert.deepEqual(result.toolCalls, [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.ts"}' } }])
  assert.deepEqual(labels, ['{"pa', '{"path":"a.ts"}'])
})

test('Gemini-style parallel calls with a repeated index and thought signatures stay separate', async () => {
  serveSse([
    {
      choices: [
        {
          delta: {
            tool_calls: [
              { index: 0, id: 'a', function: { name: 'list_files', arguments: '{}' }, extra_content: { google: { thought_signature: 's' } } },
            ],
          },
        },
      ],
    },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'b', function: { name: 'list_tags', arguments: '{}' } }] } }] },
    { choices: [{ delta: {}, finish_reason: 'STOP' }] },
  ])
  const result = await client().stream({ model: 'm', messages: [] }, {})
  assert.deepEqual(
    result.toolCalls.map((c) => [c.id, c.function.name, c.function.arguments]),
    [
      ['a', 'list_files', '{}'],
      ['b', 'list_tags', '{}'],
    ],
  )
  assert.deepEqual(result.toolCalls[0]!.extra_content, { google: { thought_signature: 's' } })
  assert.equal(result.finishReason, 'stop')
})

test('HTTP errors carry status, provider message and Retry-After', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify([{ error: { code: 429, message: 'Quota exceeded' } }]), {
      status: 429,
      headers: { 'retry-after': '7' },
    })) as typeof fetch
  await assert.rejects(client().stream({ model: 'm', messages: [] }, {}), (err: unknown) => {
    assert.ok(err instanceof LlmApiError)
    assert.equal(err.status, 429)
    assert.equal(err.message, 'Quota exceeded')
    assert.equal(err.retryAfterSec, 7)
    return true
  })
})

test('listModels strips the Gemini "models/" prefix', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ data: [{ id: 'models/gemini-2.5-flash' }, { id: 'llama' }] }))) as typeof fetch
  assert.deepEqual(await client().listModels(), ['gemini-2.5-flash', 'llama'])
})

test('portableSchema rewrites keywords Gemini rejects but keeps property names', () => {
  const out = portableSchema({
    $schema: 'x',
    type: 'object',
    additionalProperties: false,
    properties: {
      const: { type: 'string', const: 'sine' },
      n: { type: 'number', exclusiveMinimum: 0 },
      u: { oneOf: [{ type: 'string' }, { type: 'number' }] },
    },
  })
  assert.deepEqual(out, {
    type: 'object',
    properties: {
      const: { type: 'string', enum: ['sine'] },
      n: { type: 'number', minimum: 0 },
      u: { anyOf: [{ type: 'string' }, { type: 'number' }] },
    },
  })
})
