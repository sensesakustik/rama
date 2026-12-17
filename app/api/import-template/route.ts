import { NextResponse } from 'next/server'
import { attachment } from '@/lib/export/format'
import { getCatalog } from '@/lib/catalog'
import { buildImportTemplate } from '@/lib/import/excel'
import { getCurrentMember } from '@/lib/session'

export async function GET() {
  if (!(await getCurrentMember())) return NextResponse.json({ error: 'Sign in to download.' }, { status: 401 })
  const body = new Uint8Array(await buildImportTemplate(await getCatalog()))
  return new Response(body as BodyInit, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': attachment('RAMA import template.xlsx'),
      'Cache-Control': 'private, no-store',
    },
  })
}
