// The shape every saved project must have. Checked on every save and import, because a server
// action can be called with any data, not only what the app's forms send.
import { z } from 'zod'
import { LAYOUT_METHODS, MAX_RAW_WIDTH } from './engine/catalog.ts'
import type { ProjectDoc } from './engine/types.ts'

const text = (max: number) => z.string().max(max)
const name = (max = 120) => z.string().trim().min(1).max(max)
const mm = z.number().int().nonnegative().max(1_000_000)
const size = z.number().int().positive().max(1_000_000)

const deduction = z.object({ name: name(), width: size, height: size, left: mm, bottom: mm })

const wall = z.object({
  reference: name(),
  width: size,
  height: size,
  // Checked against the product catalogue by checkProject().
  panel_type: name(100),
  color: text(200),
  sheet_width: z.number().int().positive().max(MAX_RAW_WIDTH),
  sheet_height: z.number().int().positive().max(20_000),
  room: name(),
  floor: name(),
  method: z.enum(LAYOUT_METHODS),
  reuse_enabled: z.boolean(),
  deductions: z.array(deduction).max(100),
  has_fabric: z.boolean(),
  fabric_name: text(300),
  drawing_color_code: text(100),
  thickness: text(50),
  project_color: text(200),
  colorline_series: text(100),
  colorline_name: text(100),
})

export const projectDocSchema = z.object({
  floors: z.array(z.object({ name: name() })).max(500),
  rooms: z.array(z.object({ name: name(), floor: name(), method: text(50).default('Equal Division') })).max(2000),
  walls: z.array(wall).max(3000),
  current_method: z.enum(LAYOUT_METHODS).catch('Equal Division'),
  reuse: z.enum(['Yes', 'No']).catch('Yes'),
  fabric_master: z.record(text(300), z.number().int().positive().max(100_000)),
  colorline_mappings: z
    .array(
      z.object({
        drawing_code: name(100),
        thickness: name(50),
        project_color: name(200),
        series: text(100).default(''),
        colorline_name: text(100).default(''),
      }),
    )
    .max(1000),
  fabric_color_mappings: z
    .array(
      z.object({
        fabric_name: text(300),
        drawing_code: text(100).default(''),
        project_color: text(200).default(''),
        senses_color: text(100).default(''),
      }),
    )
    .max(1000),
}) satisfies z.ZodType<ProjectDoc, unknown>

export const projectMetaSchema = z.object({
  name: z.string().trim().min(1, 'Give the project a name.').max(200),
  location: z.string().trim().max(300),
})

/** Readable first problem from a failed check, e.g. "walls.3.width: Too small". */
export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0]
  if (!issue) return 'The project data is not valid.'
  const path = issue.path.join('.')
  return path ? `${path}: ${issue.message}` : issue.message
}
