import type { ChatAttachment } from '../shared/types.ts'
import type { UserContentPart } from './llm.ts'

/** Limits for files attached to one chat message. */
export const ATTACHMENT_LIMITS = {
  count: 6,
  /** Base64 characters per image (about 6 MB of image). */
  imageChars: 8_000_000,
  /** Characters per text file. */
  textChars: 200_000,
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

/** Checks what the renderer sent; anything malformed is rejected with a readable reason. */
export function normalizeAttachments(input: unknown): ChatAttachment[] {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) throw new Error('Attachments must be a list.')
  if (input.length > ATTACHMENT_LIMITS.count) throw new Error(`Attach at most ${ATTACHMENT_LIMITS.count} files to one message.`)
  return input.map((raw: unknown) => {
    const a = raw as Partial<ChatAttachment>
    const name = String(a?.name ?? 'file').replace(/[\r\n]/g, ' ').slice(0, 120) || 'file'
    const data = typeof a?.data === 'string' ? a.data : ''
    if (a?.kind === 'image') {
      const mime = String(a.mime ?? '')
      if (!IMAGE_TYPES.has(mime)) throw new Error(`"${name}" is not a PNG, JPEG or WebP image.`)
      if (!data || data.length > ATTACHMENT_LIMITS.imageChars || !/^[A-Za-z0-9+/=]+$/.test(data)) {
        throw new Error(`"${name}" is too large or could not be read.`)
      }
      return { name, kind: 'image', mime, data }
    }
    if (a?.kind === 'text') {
      if (data.length > ATTACHMENT_LIMITS.textChars) throw new Error(`"${name}" is too long to attach (limit ${ATTACHMENT_LIMITS.textChars / 1000}k characters).`)
      return { name, kind: 'text', mime: String(a.mime ?? 'text/plain').slice(0, 100), data }
    }
    throw new Error(`"${name}" is not an image or a text file.`)
  })
}

/** The text sent when a message has attachments but no words. */
export const DEFAULT_ATTACHMENT_PROMPT = 'Use the attached file(s) as a reference for this project.'

/**
 * Builds the model-facing user message. Text files are inlined after the prompt;
 * each image is introduced by name so the model can refer to it.
 */
export function userContent(prompt: string, attachments: ChatAttachment[]): string | UserContentPart[] {
  if (attachments.length === 0) return prompt
  let text = prompt
  for (const file of attachments.filter((a) => a.kind === 'text')) {
    text += `\n\nAttached file "${file.name}":\n\`\`\`\n${file.data}\n\`\`\``
  }
  const images = attachments.filter((a) => a.kind === 'image')
  if (images.length === 0) return text
  const parts: UserContentPart[] = [{ type: 'text', text }]
  for (const image of images) {
    parts.push({ type: 'text', text: `Attached image "${image.name}":` })
    parts.push({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } })
  }
  return parts
}

/**
 * Replaces images in an earlier message with a short note. Images are sent with
 * the message they belong to, not re-sent on every later turn.
 */
export function withoutImages(content: string | UserContentPart[]): string {
  if (typeof content === 'string') return content
  return content
    .map((part) => (part.type === 'text' ? part.text : '(image shown earlier in the conversation)'))
    .join('\n')
}
