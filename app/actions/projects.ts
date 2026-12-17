'use server'

import { revalidatePath } from 'next/cache'
import { logActivity } from '@/lib/activity'
import { runAction, type ActionResult } from '@/lib/action-result'
import { prisma } from '@/lib/db'
import { fromDesktopFile } from '@/lib/engine/desktop-file.ts'
import { getCatalog } from '@/lib/catalog'
import { checkProject, emptyDoc, withCatalogNames } from '@/lib/engine/editor.ts'
import type { ProjectDoc } from '@/lib/engine/types.ts'
import { estimateOutcome, type EstimateOutcome } from '@/lib/estimate-service'
import { importExcel } from '@/lib/import/excel'
import { firstIssue, projectDocSchema, projectMetaSchema } from '@/lib/project-schema'
import { memberOrThrow } from '@/lib/session'

function parseDoc(doc: unknown): ProjectDoc {
  const parsed = projectDocSchema.safeParse(doc)
  if (!parsed.success) throw new Error(`Invalid project data. ${firstIssue(parsed.error)}`)
  return parsed.data
}

function parseMeta(meta: { name: unknown; location: unknown }) {
  const parsed = projectMetaSchema.safeParse(meta)
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? 'Check the project name and location.' } as const
  return { data: parsed.data } as const
}

export async function createProject(input: { name: string; location: string }): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const member = await memberOrThrow({ edit: true })
    const meta = parseMeta(input)
    if ('error' in meta) return { ok: false, error: meta.error! }
    const project = await prisma.project.create({
      data: { ...meta.data, doc: emptyDoc() as object, createdById: member.id, updatedById: member.id },
    })
    await logActivity({
      action: 'project.created',
      summary: `Created project “${project.name}”`,
      actorId: member.id,
      projectId: project.id,
    })
    revalidatePath('/')
    return { ok: true, id: project.id }
  })
}

export async function saveProject(input: {
  id: string
  version: number
  name: string
  location: string
  doc: ProjectDoc
}): Promise<ActionResult<{ version: number; updatedAt: string }>> {
  return runAction(async () => {
    const member = await memberOrThrow({ edit: true })
    const meta = parseMeta(input)
    if ('error' in meta) return { ok: false, error: meta.error! }
    let doc: ProjectDoc
    try {
      doc = parseDoc(input.doc)
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
    const problem = checkProject(await getCatalog(), doc)
    if (problem) return { ok: false, error: problem }

    // Only saves made on top of the latest version go through, so nobody overwrites someone else's work.
    const { count } = await prisma.project.updateMany({
      where: { id: input.id, version: input.version, deletedAt: null },
      data: {
        ...meta.data,
        doc: doc as object,
        wallCount: doc.walls.length,
        version: { increment: 1 },
        updatedById: member.id,
      },
    })
    if (count === 0) {
      const current = await prisma.project.findUnique({
        where: { id: input.id },
        select: { deletedAt: true, updatedAt: true, updatedBy: { select: { name: true, email: true } } },
      })
      if (!current || current.deletedAt) return { ok: false, error: 'This project has been deleted.' }
      const who = current.updatedBy.name || current.updatedBy.email
      return {
        ok: false,
        conflict: true,
        error: `${who} saved this project after you opened it. Your changes were not saved. Copy anything you need, then reload to see the latest version.`,
      }
    }
    const saved = await prisma.project.findUniqueOrThrow({
      where: { id: input.id },
      select: { version: true, updatedAt: true },
    })
    await logActivity({
      action: 'project.saved',
      summary: `Saved “${meta.data.name}” (${doc.walls.length} wall${doc.walls.length === 1 ? '' : 's'})`,
      actorId: member.id,
      projectId: input.id,
    })
    revalidatePath('/')
    return { ok: true, version: saved.version, updatedAt: saved.updatedAt.toISOString() }
  })
}

/** Calculates the estimate for the project as it is on screen (saved or not). */
export async function calculateProject(doc: ProjectDoc): Promise<ActionResult<{ outcome: EstimateOutcome }>> {
  return runAction(async () => {
    await memberOrThrow()
    let parsed: ProjectDoc
    try {
      parsed = parseDoc(doc)
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
    return { ok: true, outcome: estimateOutcome(parsed, await getCatalog()) }
  })
}

export async function deleteProject(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const member = await memberOrThrow({ edit: true })
    const project = await prisma.project.findFirst({ where: { id, deletedAt: null } })
    if (!project) return { ok: false, error: 'This project no longer exists.' }
    if (project.createdById !== member.id && member.role !== 'SUPER_ADMIN') {
      return { ok: false, error: 'Only the person who created this project, or a Super Admin, can delete it.' }
    }
    await prisma.project.update({ where: { id }, data: { deletedAt: new Date(), updatedById: member.id } })
    await logActivity({
      action: 'project.deleted',
      summary: `Deleted project “${project.name}”`,
      actorId: member.id,
      projectId: id,
    })
    revalidatePath('/')
    return { ok: true }
  })
}

export async function duplicateProject(id: string): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const member = await memberOrThrow({ edit: true })
    const src = await prisma.project.findFirst({ where: { id, deletedAt: null } })
    if (!src) return { ok: false, error: 'This project no longer exists.' }
    const copy = await prisma.project.create({
      data: {
        name: `${src.name} (copy)`.slice(0, 200),
        location: src.location,
        doc: src.doc as object,
        wallCount: src.wallCount,
        createdById: member.id,
        updatedById: member.id,
      },
    })
    await logActivity({
      action: 'project.created',
      summary: `Copied “${src.name}” to “${copy.name}”`,
      actorId: member.id,
      projectId: copy.id,
    })
    revalidatePath('/')
    return { ok: true, id: copy.id }
  })
}

export interface ImportPreview {
  name: string
  location: string
  doc: ProjectDoc
  preview: { floors: number; rooms: number; walls: number; deductions: number }
}

/** Reads an uploaded desktop project (.json) or Excel template (.xlsx) without saving anything. */
export async function previewImport(formData: FormData): Promise<ActionResult<ImportPreview>> {
  return runAction(async () => {
    await memberOrThrow({ edit: true })
    const file = formData.get('file')
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Choose a file to import.' }
    const lower = file.name.toLowerCase()
    if (lower.endsWith('.xlsx')) {
      const imported = await importExcel(await file.arrayBuffer(), await getCatalog())
      return { ok: true, ...imported }
    }
    if (lower.endsWith('.json')) {
      let data: unknown
      try {
        data = JSON.parse(await file.text())
      } catch {
        return { ok: false, error: 'This file is not valid JSON.' }
      }
      let converted: ReturnType<typeof fromDesktopFile>
      try {
        converted = fromDesktopFile(data)
      } catch (err) {
        return { ok: false, error: (err as Error).message }
      }
      const parsed = projectDocSchema.safeParse(converted.doc)
      if (!parsed.success) return { ok: false, error: `This project file has a problem. ${firstIssue(parsed.error)}` }
      // Desktop files use older product names, e.g. "Plain Panel" for Solid Panel.
      const catalog = await getCatalog()
      const doc = withCatalogNames(catalog, parsed.data)
      const problem = checkProject(catalog, doc)
      if (problem) return { ok: false, error: problem }
      return {
        ok: true,
        name: converted.name,
        location: converted.location,
        doc,
        preview: {
          floors: new Set(doc.walls.map((w) => w.floor)).size,
          rooms: new Set(doc.walls.map((w) => `${w.floor}\u0000${w.room}`)).size,
          walls: doc.walls.length,
          deductions: doc.walls.reduce((s, w) => s + w.deductions.length, 0),
        },
      }
    }
    return { ok: false, error: 'Import a RAMA project file (.json) or the RAMA Excel template (.xlsx).' }
  })
}

export async function createImportedProject(input: {
  name: string
  location: string
  doc: ProjectDoc
}): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const member = await memberOrThrow({ edit: true })
    const meta = parseMeta(input)
    if ('error' in meta) return { ok: false, error: meta.error! }
    let doc: ProjectDoc
    try {
      doc = parseDoc(input.doc)
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
    const problem = checkProject(await getCatalog(), doc)
    if (problem) return { ok: false, error: problem }
    const project = await prisma.project.create({
      data: {
        ...meta.data,
        doc: doc as object,
        wallCount: doc.walls.length,
        createdById: member.id,
        updatedById: member.id,
      },
    })
    await logActivity({
      action: 'project.imported',
      summary: `Imported “${project.name}” (${doc.walls.length} walls)`,
      actorId: member.id,
      projectId: project.id,
    })
    revalidatePath('/')
    return { ok: true, id: project.id }
  })
}
