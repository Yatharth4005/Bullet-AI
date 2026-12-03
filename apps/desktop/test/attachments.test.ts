import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ATTACHMENT_LIMITS, normalizeAttachments, userContent, withoutImages } from '../src/main/attachments.ts'

const png = { name: 'screen.png', kind: 'image', mime: 'image/png', data: 'iVBORw0KGgo=' }
const csv = { name: 'tags.csv', kind: 'text', mime: 'text/csv', data: 'tag,value\nline1.rate,120' }

test('accepts images and text files, nothing else', () => {
  assert.deepEqual(normalizeAttachments(undefined), [])
  assert.equal(normalizeAttachments([png, csv]).length, 2)
  assert.throws(() => normalizeAttachments([{ ...png, mime: 'image/svg+xml' }]), /PNG, JPEG or WebP/)
  assert.throws(() => normalizeAttachments([{ ...png, data: 'not base64!' }]), /too large or could not be read/)
  assert.throws(() => normalizeAttachments([{ name: 'x.pdf', kind: 'pdf', data: '' }]), /not an image or a text file/)
  assert.throws(() => normalizeAttachments(Array(ATTACHMENT_LIMITS.count + 1).fill(csv)), /at most/)
  assert.throws(() => normalizeAttachments([{ ...csv, data: 'a'.repeat(ATTACHMENT_LIMITS.textChars + 1) }]), /too long/)
})

test('a plain prompt stays a string', () => {
  assert.equal(userContent('Add a trend', []), 'Add a trend')
})

test('text files are inlined after the prompt', () => {
  const content = userContent('Use these tags', normalizeAttachments([csv]))
  assert.equal(typeof content, 'string')
  assert.match(content as string, /Attached file "tags.csv":\n```\ntag,value/)
})

test('images become named image parts', () => {
  const content = userContent('Match this layout', normalizeAttachments([png, csv]))
  assert.ok(Array.isArray(content))
  assert.equal(content[0]!.type, 'text')
  assert.match((content[0] as { text: string }).text, /tags\.csv/)
  assert.deepEqual(content[1], { type: 'text', text: 'Attached image "screen.png":' })
  assert.deepEqual(content[2], { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } })
})

test('earlier images are replaced by a note', () => {
  const content = userContent('Match this layout', normalizeAttachments([png]))
  const text = withoutImages(content)
  assert.doesNotMatch(text, /base64/)
  assert.match(text, /Match this layout/)
  assert.match(text, /image shown earlier/)
})
