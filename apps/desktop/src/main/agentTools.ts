import { z } from 'zod'
import { portableSchema, type FunctionTool } from './llm.ts'
import type { LiveTag, SimTag } from '../shared/types.ts'
import {
  deleteProjectFile,
  listProjectFiles,
  ProjectPathError,
  readProjectFile,
  writeProjectFile,
} from './projectFiles.ts'

export interface AppProblemLike {
  kind: 'build' | 'runtime'
  message: string
}

/** Everything a tool may touch. Paths are confined to `projectDir` by projectFiles. */
export interface ToolContext {
  projectDir: string
  listTags(): LiveTag[]
  setSimulatedTags(upsert: SimTag[], remove: string[]): Promise<string>
  checkApp(): Promise<AppProblemLike[]>
  onFilesChanged(): void
}

/** An error whose message is meant for the model to read and act on. */
export class ToolError extends Error {}

interface ToolSpec<S extends z.ZodType> {
  name: string
  description: string
  schema: S
  /** Short present-tense line shown in the chat while the tool runs. */
  label(input: Partial<z.infer<S>>): string
  run(input: z.infer<S>, ctx: ToolContext): Promise<string>
}

function tool<S extends z.ZodType>(spec: ToolSpec<S>): ToolSpec<S> {
  return spec
}

const filePath = z.string().min(1).describe('Path relative to the project root, e.g. "src/App.tsx".')

const signal = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('sine'),
    min: z.number(),
    max: z.number(),
    periodSec: z.number().positive().describe('Seconds for one full oscillation.'),
    noise: z.number().min(0).max(1).optional().describe('Random jitter as a fraction of the range. Default 0.04.'),
  }),
  z.object({
    kind: z.literal('walk'),
    min: z.number(),
    max: z.number(),
    step: z.number().positive().describe('Largest change per second.'),
  }),
  z.object({
    kind: z.literal('counter'),
    ratePerSec: z.number().describe('Average increase per second.'),
    resetAt: z.number().positive().optional().describe('Wrap to 0 on reaching this total.'),
    jitter: z.number().min(0).max(1).optional(),
  }),
  z.object({ kind: z.literal('toggle'), onSec: z.number().positive(), offSec: z.number().positive() }),
  z.object({
    kind: z.literal('states'),
    values: z.array(z.union([z.string(), z.number()])).min(1),
    dwellSec: z.number().positive().describe('Roughly how long each state is held.'),
    weights: z.array(z.number().min(0)).optional().describe('Relative likelihood of each value, same order as `values`.'),
  }),
  z.object({ kind: z.literal('constant'), value: z.union([z.number(), z.boolean(), z.string()]) }),
])

const simTag = z.object({
  name: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)*$/, 'Use dotted names like "line1.filler.speed".')
    .describe('Dotted tag name: area.equipment.measurement, e.g. "boiler1.steam_pressure".'),
  description: z.string().optional().describe('Human-readable name shown as the default widget label.'),
  unit: z.string().optional(),
  min: z.number().optional().describe('Low end of the engineering range (default gauge scale).'),
  max: z.number().optional().describe('High end of the engineering range.'),
  signal,
})

function formatSample(tag: LiveTag): string {
  const s = tag.sample
  if (!s) return 'no value yet'
  const v = typeof s.v === 'number' ? String(Math.round(s.v * 1000) / 1000) : JSON.stringify(s.v)
  return s.q === 'good' ? v : `${v} (${s.q})`
}

export const TOOLS = [
  tool({
    name: 'list_files',
    description: 'List every file in the project with its size. Call this before making changes to a project you have not read yet.',
    schema: z.object({}),
    label: () => 'Looking through the project',
    async run(_input, ctx) {
      const files = await listProjectFiles(ctx.projectDir)
      if (!files.length) return 'The project has no files yet.'
      return files.map((f) => `${f.path}  (${f.size} bytes)`).join('\n')
    },
  }),
  tool({
    name: 'read_file',
    description: 'Read a text file from the project.',
    schema: z.object({ path: filePath }),
    label: (i) => (i.path ? `Reading ${i.path}` : 'Reading a file'),
    run: (input, ctx) => readProjectFile(ctx.projectDir, input.path),
  }),
  tool({
    name: 'write_file',
    description:
      'Create a file or replace its entire contents. Use for new files and full rewrites; use edit_file for changes to part of an existing file. The live preview reloads on every write.',
    schema: z.object({ path: filePath, content: z.string().describe('The complete new contents of the file.') }),
    label: (i) => (i.path ? `Writing ${i.path}` : 'Writing a file'),
    async run(input, ctx) {
      await writeProjectFile(ctx.projectDir, input.path, input.content)
      ctx.onFilesChanged()
      return `Wrote ${input.path} (${input.content.length} characters).`
    },
  }),
  tool({
    name: 'edit_file',
    description:
      'Replace an exact piece of text in an existing file. `old_string` must match the file exactly, including whitespace, and must be unique unless `replace_all` is true — include enough surrounding lines to make it unique.',
    schema: z.object({
      path: filePath,
      old_string: z.string().min(1),
      new_string: z.string(),
      replace_all: z.boolean().optional(),
    }),
    label: (i) => (i.path ? `Editing ${i.path}` : 'Editing a file'),
    async run(input, ctx) {
      const current = await readProjectFile(ctx.projectDir, input.path)
      const count = current.split(input.old_string).length - 1
      if (count === 0) {
        throw new ToolError(`old_string was not found in ${input.path}. Read the file again and copy the text exactly.`)
      }
      if (count > 1 && !input.replace_all) {
        throw new ToolError(`old_string appears ${count} times in ${input.path}. Add surrounding lines to make it unique, or set replace_all.`)
      }
      const next = input.replace_all
        ? current.split(input.old_string).join(input.new_string)
        : current.replace(input.old_string, () => input.new_string)
      await writeProjectFile(ctx.projectDir, input.path, next)
      ctx.onFilesChanged()
      return `Edited ${input.path} (${count} replacement${count === 1 ? '' : 's'}).`
    },
  }),
  tool({
    name: 'delete_file',
    description: 'Delete a file from the project. Make sure nothing still imports it.',
    schema: z.object({ path: filePath }),
    label: (i) => (i.path ? `Removing ${i.path}` : 'Removing a file'),
    async run(input, ctx) {
      await deleteProjectFile(ctx.projectDir, input.path)
      ctx.onFilesChanged()
      return `Deleted ${input.path}.`
    },
  }),
  tool({
    name: 'list_tags',
    description:
      'List the live plant signals (tags) available to this project: name, type, unit, range, description, current value and which source provides them. Call this before building anything that shows data, and use tag names exactly as listed.',
    schema: z.object({}),
    label: () => 'Checking which signals are available',
    async run(_input, ctx) {
      const tags = ctx.listTags()
      if (!tags.length) {
        return 'No tags are available: this project has no running data source. Use set_simulated_tags to create realistic simulated signals, and tell the user the data is simulated until they connect a real source in the Data tab.'
      }
      return tags
        .map((t) => {
          const range = t.min !== undefined && t.max !== undefined ? ` range ${t.min}–${t.max}` : ''
          const parts = [`${t.name}  [${t.type}${t.unit ? `, ${t.unit}` : ''}${range}]`]
          if (t.description) parts.push(`"${t.description}"`)
          parts.push(`now: ${formatSample(t)}`, `source: ${t.source}`)
          return parts.join('  ')
        })
        .join('\n')
    },
  }),
  tool({
    name: 'set_simulated_tags',
    description:
      'Add or update simulated tags in the project\'s built-in simulator, and optionally remove some. Use this when the user needs signals that do not exist yet, so the dashboard shows moving, realistic values. Choose ranges, units and behaviour a real plant would show. Existing simulated tags not mentioned are kept. Always tell the user which data is simulated.',
    schema: z.object({
      tags: z.array(simTag).describe('Tags to add, or to replace when the name already exists.'),
      remove: z.array(z.string()).optional().describe('Names of simulated tags to delete.'),
    }),
    label: () => 'Setting up simulated signals',
    run: (input, ctx) => ctx.setSimulatedTags(input.tags as SimTag[], input.remove ?? []),
  }),
  tool({
    name: 'check_app',
    description:
      'Compile every source file and collect errors from the running preview. Call this after you finish a set of edits and fix anything it reports before ending your turn. Returns "No problems found." when the app is healthy.',
    schema: z.object({}),
    label: () => 'Checking the app for errors',
    async run(_input, ctx) {
      const problems = await ctx.checkApp()
      if (!problems.length) return 'No problems found.'
      return problems.map((p, i) => `${i + 1}. [${p.kind}] ${p.message}`).join('\n\n')
    },
  }),
] as const

export type ToolName = (typeof TOOLS)[number]['name']

type AnySpec = ToolSpec<z.ZodType>

function find(name: string): AnySpec | undefined {
  return (TOOLS as readonly unknown[] as AnySpec[]).find((t) => t.name === name)
}

/** Tool definitions in the OpenAI-compatible `tools` format. Stable order and content between calls. */
export function toolDefinitions(): FunctionTool[] {
  return (TOOLS as readonly unknown[] as AnySpec[]).map((t) => {
    const schema = portableSchema(z.toJSONSchema(t.schema)) as { properties?: Record<string, unknown> }
    const hasParams = Object.keys(schema.properties ?? {}).length > 0
    return {
      type: 'function' as const,
      function: {
        name: t.name,
        description: t.description,
        // Gemini rejects an object schema with no properties, so omit it for argument-less tools.
        ...(hasParams ? { parameters: schema as Record<string, unknown> } : {}),
      },
    }
  })
}

export function toolLabel(name: string, partialInput: unknown): string {
  const spec = find(name)
  if (!spec) return name
  const input = partialInput && typeof partialInput === 'object' ? (partialInput as Record<string, unknown>) : {}
  return spec.label(input)
}

export interface ToolOutcome {
  content: string
  isError: boolean
}

/**
 * Validate and run one tool call. Never throws: every failure becomes an error
 * result the model can read, so a tool_use always gets its tool_result.
 */
export async function runTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const spec = find(name)
  if (!spec) return { content: `Unknown tool "${name}".`, isError: true }
  // Providers do not reliably enforce the schema, and the portable schema sent to
  // them is looser than the real one — so validate here before acting.
  const parsed = spec.schema.safeParse(rawInput)
  if (!parsed.success) {
    return { content: `Invalid input for ${name}: ${z.prettifyError(parsed.error)}`, isError: true }
  }
  try {
    return { content: await spec.run(parsed.data, ctx), isError: false }
  } catch (err) {
    if (err instanceof ToolError || err instanceof ProjectPathError) return { content: err.message, isError: true }
    return { content: `${name} failed: ${err instanceof Error ? err.message : String(err)}`, isError: true }
  }
}
