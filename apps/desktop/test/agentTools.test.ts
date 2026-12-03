import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { runTool, toolDefinitions, toolLabel, type ToolContext } from '../src/main/agentTools.ts'
import type { SimTag } from '../src/shared/types.ts'

let root = ''
let project = ''
let simulated: SimTag[] = []
let changes = 0

const ctx = (): ToolContext => ({
  projectDir: project,
  listTags: () => [],
  setSimulatedTags: async (upsert) => {
    simulated = upsert
    return `ok ${upsert.length}`
  },
  checkApp: async () => [],
  onFilesChanged: () => changes++,
})

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'bullet-tools-'))
  project = path.join(root, 'project')
  await fs.mkdir(path.join(project, 'src'), { recursive: true })
  await fs.mkdir(path.join(project, '.bullet'), { recursive: true })
  await fs.writeFile(path.join(project, 'src', 'App.tsx'), 'const a = 1\nconst b = 1\n')
  await fs.writeFile(path.join(project, '.bullet', 'chat.json'), '{}')
  await fs.writeFile(path.join(root, 'secret.txt'), 'outside the project')
})

after(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

test('file tools read, write and edit inside the project', async () => {
  const before = changes
  let r = await runTool('write_file', { path: 'src/components/Card.tsx', content: 'export const Card = 1\n' }, ctx())
  assert.equal(r.isError, false)
  assert.equal(await fs.readFile(path.join(project, 'src/components/Card.tsx'), 'utf8'), 'export const Card = 1\n')

  r = await runTool('read_file', { path: 'src/App.tsx' }, ctx())
  assert.equal(r.content, 'const a = 1\nconst b = 1\n')

  r = await runTool('edit_file', { path: 'src/App.tsx', old_string: 'const a = 1', new_string: 'const a = $1' }, ctx())
  assert.equal(r.isError, false)
  assert.equal(await fs.readFile(path.join(project, 'src/App.tsx'), 'utf8'), 'const a = $1\nconst b = 1\n', '$ in the replacement is literal')

  r = await runTool('list_files', {}, ctx())
  assert.match(r.content, /src\/App\.tsx/)
  assert.match(r.content, /src\/components\/Card\.tsx/)
  assert.doesNotMatch(r.content, /chat\.json/, 'app-managed files are hidden')

  r = await runTool('delete_file', { path: 'src/components/Card.tsx' }, ctx())
  assert.equal(r.isError, false)
  assert.equal(changes - before, 3, 'each write, edit and delete notifies the UI')
})

test('edit_file refuses ambiguous or missing matches', async () => {
  await fs.writeFile(path.join(project, 'src', 'dup.ts'), 'x = 1\nx = 1\n')
  let r = await runTool('edit_file', { path: 'src/dup.ts', old_string: 'x = 1', new_string: 'x = 2' }, ctx())
  assert.equal(r.isError, true)
  assert.match(r.content, /appears 2 times/)
  r = await runTool('edit_file', { path: 'src/dup.ts', old_string: 'nope', new_string: 'y' }, ctx())
  assert.equal(r.isError, true)
  r = await runTool('edit_file', { path: 'src/dup.ts', old_string: 'x = 1', new_string: 'x = 2', replace_all: true }, ctx())
  assert.equal(r.isError, false)
  assert.equal(await fs.readFile(path.join(project, 'src', 'dup.ts'), 'utf8'), 'x = 2\nx = 2\n')
})

test('paths cannot leave the project or reach app-managed folders', async () => {
  const escapes = ['../secret.txt', '..\\secret.txt', 'src/../../secret.txt', path.join(root, 'secret.txt'), '.bullet/chat.json', 'node_modules/react/index.js', '.']
  for (const p of escapes) {
    const read = await runTool('read_file', { path: p }, ctx())
    assert.equal(read.isError, true, `read_file should refuse ${p}`)
    const write = await runTool('write_file', { path: p, content: 'x' }, ctx())
    assert.equal(write.isError, true, `write_file should refuse ${p}`)
  }
  assert.equal(await fs.readFile(path.join(root, 'secret.txt'), 'utf8'), 'outside the project')
  assert.equal(await fs.readFile(path.join(project, '.bullet', 'chat.json'), 'utf8'), '{}')
})

test('a link pointing outside the project is not followed', async (t) => {
  const link = path.join(project, 'src', 'outside')
  try {
    await fs.symlink(root, link, 'junction')
  } catch {
    t.skip('cannot create links on this system')
    return
  }
  try {
    const read = await runTool('read_file', { path: 'src/outside/secret.txt' }, ctx())
    assert.equal(read.isError, true)
    const write = await runTool('write_file', { path: 'src/outside/planted.txt', content: 'x' }, ctx())
    assert.equal(write.isError, true)
    await assert.rejects(fs.stat(path.join(root, 'planted.txt')))
  } finally {
    await fs.unlink(link).catch(() => fs.rmdir(link))
  }
})

test('inputs are validated before a tool runs', async () => {
  let r = await runTool('write_file', { path: 'src/x.ts' }, ctx())
  assert.equal(r.isError, true, 'truncated input (missing content) is rejected')
  await assert.rejects(fs.stat(path.join(project, 'src', 'x.ts')))

  r = await runTool('set_simulated_tags', { tags: [{ name: 'bad name!', signal: { kind: 'sine', min: 0, max: 1, periodSec: 10 } }] }, ctx())
  assert.equal(r.isError, true)
  r = await runTool('set_simulated_tags', { tags: [{ name: 'boiler1.pressure', unit: 'bar', signal: { kind: 'walk', min: 8, max: 12, step: 0.1 } }] }, ctx())
  assert.equal(r.isError, false)
  assert.equal(simulated[0]?.name, 'boiler1.pressure')

  r = await runTool('no_such_tool', {}, ctx())
  assert.equal(r.isError, true)
})

test('tool definitions are valid object schemas with stable order', () => {
  const defs = toolDefinitions()
  assert.deepEqual(
    defs.map((d) => d.function.name),
    ['list_files', 'read_file', 'write_file', 'edit_file', 'delete_file', 'list_tags', 'set_simulated_tags', 'check_app'],
  )
  for (const d of defs) {
    assert.equal(d.type, 'function')
    const params = d.function.parameters
    if (!params) continue // argument-less tools omit parameters (Gemini rejects empty objects)
    assert.equal(params.type, 'object')
    // Keywords Gemini's function calling rejects must not appear anywhere.
    const json = JSON.stringify(params)
    for (const banned of ['"$schema"', '"oneOf"', '"const"', '"exclusiveMinimum"', '"additionalProperties"']) {
      assert.ok(!json.includes(banned), `${d.function.name} schema contains ${banned}`)
    }
  }
  assert.ok(!defs.find((d) => d.function.name === 'list_files')!.function.parameters)
  assert.deepEqual(JSON.stringify(toolDefinitions()), JSON.stringify(defs), 'byte-identical between calls')
  assert.equal(toolLabel('write_file', { path: 'src/App.tsx' }), 'Writing src/App.tsx')
  assert.equal(toolLabel('write_file', {}), 'Writing a file')
})
