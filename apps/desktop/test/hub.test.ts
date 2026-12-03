import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { TagHub } from '../src/main/hub.ts'
import { readPath, topicMatches, topicToTag, toTagValue } from '../src/main/sources/util.ts'
import type { SimulatorSource } from '../src/shared/types.ts'

const SIM: SimulatorSource = {
  id: 'sim',
  type: 'simulator',
  name: 'Simulator',
  enabled: true,
  intervalMs: 250,
  tags: [
    { name: 'tank.level', unit: '%', description: 'Tank level', signal: { kind: 'sine', min: 20, max: 80, periodSec: 60 } },
    { name: 'pump.running', signal: { kind: 'toggle', onSec: 30, offSec: 10 } },
    { name: 'line.state', signal: { kind: 'states', values: ['Running', 'Idle'], dwellSec: 20 } },
    { name: 'line.count', signal: { kind: 'counter', ratePerSec: 2 } },
  ],
}

test('simulator publishes typed tags with metadata and backfilled history', () => {
  const hub = new TagHub()
  try {
    hub.setSources([SIM])
    const tags = hub.listTags()
    assert.deepEqual(tags.map((t) => t.name), ['line.count', 'line.state', 'pump.running', 'tank.level'])
    const level = tags.find((t) => t.name === 'tank.level')!
    assert.equal(level.type, 'number')
    assert.equal(level.unit, '%')
    assert.equal(level.min, 20)
    assert.equal(level.max, 80)
    assert.equal(level.sample?.q, 'good')
    assert.ok(typeof level.sample?.v === 'number' && level.sample.v >= 20 && level.sample.v <= 80)
    assert.equal(tags.find((t) => t.name === 'pump.running')!.type, 'boolean')
    assert.equal(tags.find((t) => t.name === 'line.state')!.type, 'string')

    const history = hub.getHistory('tank.level', 900, 100)
    assert.ok(history.length > 50 && history.length <= 100, `expected a downsampled backfill, got ${history.length}`)
    assert.ok(history.every(([, v]) => v >= 20 && v <= 80))
    for (let i = 1; i < history.length; i++) assert.ok(history[i]![0] > history[i - 1]![0], 'history is time-ordered')
    assert.deepEqual(hub.getHistory('line.state', 900, 100), [], 'string tags keep no numeric history')
    assert.equal(hub.statuses()[0]?.state, 'running')
  } finally {
    hub.dispose()
  }
})

test('removing or disabling a source removes its tags', () => {
  const hub = new TagHub()
  try {
    hub.setSources([SIM])
    assert.equal(hub.listTags().length, 4)
    hub.setSources([{ ...SIM, enabled: false }])
    assert.equal(hub.listTags().length, 0)
    hub.setSources([{ ...SIM, tags: SIM.tags.slice(0, 1) }])
    assert.deepEqual(hub.listTags().map((t) => t.name), ['tank.level'])
    hub.setSources([])
    assert.equal(hub.listTags().length, 0)
    assert.equal(hub.statuses().length, 0)
  } finally {
    hub.dispose()
  }
})

test('websocket clients get hello, live updates for subscribed tags only, and history', async () => {
  const hub = new TagHub()
  const server = http.createServer()
  server.on('upgrade', (req, socket, head) => hub.handleUpgrade(req, socket, head))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as AddressInfo).port
  const ws = new WebSocket(`ws://127.0.0.1:${port}/__bullet/tags`)
  try {
    hub.setSources([SIM])
    const messages: Record<string, unknown>[] = []
    ws.on('message', (raw) => messages.push(JSON.parse(String(raw)) as Record<string, unknown>))
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve())
      ws.once('error', reject)
    })
    ws.send(JSON.stringify({ type: 'subscribe', tags: ['tank.level'] }))
    ws.send(JSON.stringify({ type: 'history', id: 7, tag: 'tank.level', windowSec: 600, maxPoints: 50 }))
    ws.send('not json — must be ignored')
    await new Promise((r) => setTimeout(r, 1200))

    const hello = messages.find((m) => m.type === 'hello') as { tags: { name: string }[] } | undefined
    assert.ok(hello, 'hello received')
    assert.equal(hello.tags.length, 4)

    const updates = messages.filter((m) => m.type === 'update') as { values: Record<string, { v: unknown; q: string }> }[]
    assert.ok(updates.length >= 2, `expected an immediate value plus live updates, got ${updates.length}`)
    for (const u of updates) assert.deepEqual(Object.keys(u.values), ['tank.level'], 'only subscribed tags are sent')

    const history = messages.find((m) => m.type === 'history') as { id: number; points: [number, number][] } | undefined
    assert.equal(history?.id, 7)
    assert.ok(history!.points.length > 10 && history!.points.length <= 50)
  } finally {
    ws.terminate()
    hub.dispose()
    await new Promise((r) => server.close(r))
  }
})

test('payload helpers', () => {
  assert.equal(readPath({ a: { b: [{ c: 5 }] } }, 'a.b[0].c'), 5)
  assert.equal(readPath({ a: 1 }, 'a.b.c'), undefined)
  assert.equal(toTagValue('42.5'), 42.5)
  assert.equal(toTagValue('true'), true)
  assert.equal(toTagValue('RUN'), 'RUN')
  assert.equal(toTagValue(''), undefined)
  assert.equal(toTagValue({ nested: 1 }), undefined)
  assert.equal(toTagValue(Number.NaN), undefined)
  assert.ok(topicMatches('plant/+/temp', 'plant/line1/temp'))
  assert.ok(topicMatches('plant/#', 'plant/line1/temp'))
  assert.ok(!topicMatches('plant/+/temp', 'plant/line1/sub/temp'))
  assert.ok(!topicMatches('plant/line1', 'plant/line1/temp'))
  assert.equal(topicToTag('plant/line 1/temp'), 'plant.line_1.temp')
})
