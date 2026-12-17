import { NextResponse } from 'next/server'
import { logActivity } from '@/lib/activity'
import { getCatalog } from '@/lib/catalog'
import { prisma } from '@/lib/db'
import { toDesktopFile } from '@/lib/engine/desktop-file.ts'
import { EstimateError, type ProjectDoc } from '@/lib/engine/types.ts'
import { calculate } from '@/lib/estimate-service'
import { buildExcel } from '@/lib/export/excel'
import { attachment, safeFileName } from '@/lib/export/format'
import { buildSalesPdf } from '@/lib/export/pdf'
import { getCurrentMember } from '@/lib/session'

// Downloads of a saved project: ?format=xlsx (quantities workbook), pdf (sales quantities) or json
// (project file the desktop app can open). Reports are always calculated from the saved version.

const FORMATS = {
  xlsx: { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', label: 'Excel quantities' },
  pdf: { type: 'application/pdf', label: 'sales PDF' },
  json: { type: 'application/json', label: 'project file' },
} as const

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const member = await getCurrentMember()
  if (!member) return NextResponse.json({ error: 'Sign in to download.' }, { status: 401 })
  const { id } = await params
  const format = new URL(request.url).searchParams.get('format') ?? ''
  if (!(format in FORMATS)) return NextResponse.json({ error: 'Unknown format.' }, { status: 400 })
  const kind = format as keyof typeof FORMATS

  const project = await prisma.project.findFirst({ where: { id, deletedAt: null } })
  if (!project) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
  const doc = project.doc as unknown as ProjectDoc
  const meta = { name: project.name, location: project.location }
  const base = safeFileName(project.name)

  let body: Uint8Array | string
  let fileName: string
  try {
    if (kind === 'json') {
      body = JSON.stringify(toDesktopFile(project.name, project.location, doc), null, 2)
      fileName = `RAMA - ${base}.json`
    } else {
      const catalog = await getCatalog()
      const calc = calculate(doc, catalog)
      if (kind === 'xlsx') {
        body = new Uint8Array(await buildExcel(meta, doc, calc, catalog))
        fileName = `RAMA - ${base} Quantity.xlsx`
      } else {
        body = await buildSalesPdf(meta, calc.salesRows)
        fileName = `RAMA - ${base} Sales Quantities.pdf`
      }
    }
  } catch (err) {
    if (err instanceof EstimateError) return NextResponse.json({ error: err.message }, { status: 422 })
    throw err
  }

  await logActivity({
    action: 'project.exported',
    summary: `Downloaded the ${FORMATS[kind].label} for “${project.name}”`,
    actorId: member.id,
    projectId: project.id,
  })
  return new Response(body as BodyInit, {
    headers: {
      'Content-Type': FORMATS[kind].type,
      'Content-Disposition': attachment(fileName),
      'Cache-Control': 'private, no-store',
    },
  })
}
