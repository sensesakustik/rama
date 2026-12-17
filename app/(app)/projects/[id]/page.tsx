import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCatalog, getCatalogData } from '@/lib/catalog'
import { prisma } from '@/lib/db'
import type { ProjectDoc } from '@/lib/engine/types.ts'
import { estimateOutcome } from '@/lib/estimate-service'
import { canEdit, requireMember } from '@/lib/session'
import { CatalogProvider } from '@/components/editor/catalog-context'
import ProjectEditor from '@/components/editor/ProjectEditor'

async function load(id: string) {
  return prisma.project.findFirst({
    where: { id, deletedAt: null },
    include: { updatedBy: { select: { name: true, email: true } } },
  })
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const project = await prisma.project.findFirst({ where: { id, deletedAt: null }, select: { name: true } })
  return { title: project?.name ?? 'Project' }
}

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const member = await requireMember()
  const { id } = await params
  const project = await load(id)
  if (!project) notFound()
  const doc = project.doc as unknown as ProjectDoc
  const [catalog, catalogData] = await Promise.all([getCatalog(), getCatalogData()])

  return (
    <CatalogProvider data={catalogData}>
      <ProjectEditor
        key={`${project.id}-${project.version}`}
        project={{
          id: project.id,
          name: project.name,
          location: project.location,
          version: project.version,
          updatedAt: project.updatedAt.toISOString(),
          updatedBy: project.updatedBy.name || project.updatedBy.email,
        }}
        initialDoc={doc}
        initialOutcome={doc.walls.length ? estimateOutcome(doc, catalog) : null}
        readOnly={!canEdit(member)}
      />
    </CatalogProvider>
  )
}
