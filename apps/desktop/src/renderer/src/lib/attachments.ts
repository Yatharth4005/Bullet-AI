import type { ChatAttachment } from '../../../shared/types.ts'

/** An attachment waiting in the composer, with a preview for images. */
export interface PendingAttachment extends ChatAttachment {
  id: string
  /** data: URL for an image thumbnail. */
  preview?: string
}

export const MAX_ATTACHMENTS = 6
/** Longest side of an image sent to the model. Larger pictures are scaled down. */
const MAX_IMAGE_SIDE = 2000
const MAX_TEXT_BYTES = 200_000

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'csv', 'tsv', 'json', 'xml', 'yaml', 'yml', 'log', 'ini', 'toml', 'sql',
  'ts', 'tsx', 'js', 'jsx', 'css', 'html', 'htm', 'py', 'sh', 'env',
])

/** What the file picker offers. */
export const ACCEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', ...[...TEXT_EXTENSIONS].map((e) => `.${e}`)].join(',')

function extension(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
}

function newId(): string {
  return Math.random().toString(36).slice(2, 10)
}

/** Draws the image to a canvas, scaled to fit, and re-encodes it as PNG or JPEG. */
async function readImage(file: File, name: string): Promise<PendingAttachment> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`"${name}" could not be read as an image.`)
  })
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  // Photos stay JPEG; screenshots and anything else become PNG to keep text crisp.
  const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
  const url = canvas.toDataURL(mime, 0.9)
  return { id: newId(), name, kind: 'image', mime, data: url.slice(url.indexOf(',') + 1), preview: url }
}

/** Turns a picked, pasted or dropped file into an attachment, or explains why it cannot be one. */
export async function readAttachment(file: File, pasted = false): Promise<PendingAttachment> {
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const name = pasted && /^image\.\w+$/.test(file.name) ? `Pasted image ${time}.png` : file.name || 'file'
  if (file.type.startsWith('image/')) return readImage(file, name)
  if (file.type.startsWith('text/') || file.type === 'application/json' || TEXT_EXTENSIONS.has(extension(name))) {
    if (file.size > MAX_TEXT_BYTES) throw new Error(`"${name}" is too large to attach (limit 200 KB).`)
    return { id: newId(), name, kind: 'text', mime: file.type || 'text/plain', data: await file.text() }
  }
  throw new Error(`"${name}" cannot be attached. Use an image, or a text file such as CSV, JSON, a log or code.`)
}
