import type { Metadata } from 'next'
import Link from 'next/link'
import type { Prisma } from '@/app/generated/prisma/client'
import { prisma } from '@/lib/db'
import { canEdit, requireMember } from '@/lib/session'
import { ButtonLink } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/notice'
import { formatDateTime, formatRelative, plural } from '@/components/ui/format'
import ImportProjectButton from '@/components/projects/ImportProjectButton'
import NewProjectButton from '@/components/projects/NewProjectButton'
import ProjectRowActions from '@/components/projects/ProjectRowActions'

export const metadata: Metadata = { title: 'Projects' }

const LIMIT = 200

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const member = await requireMember()
  const { q = '', show } = await searchParams
  const query = q.trim().slice(0, 100)
  const mineOnly = show === 'mine'
  const editor = canEdit(member)

  const where: Prisma.ProjectWhereInput = {
    deletedAt: null,
    ...(mineOnly ? { createdById: member.id } : {}),
    ...(query
      ? {
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { location: { contains: query, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [projects, total] = await Promise.all([
    prisma.project.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: LIMIT,
      select: {
        id: true,
        name: true,
        location: true,
        wallCount: true,
        updatedAt: true,
        createdById: true,
        createdBy: { select: { name: true, email: true } },
        updatedBy: { select: { name: true, email: true } },
      },
    }),
    prisma.project.count({ where }),
  ])

  const tabHref = (mine: boolean) => {
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    if (mine) params.set('show', 'mine')
    const s = params.toString()
    return s ? `/?${s}` : '/'
  }

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Projects</h1>
          <p className="mt-1 text-sm text-senses-gray-600">
            Wall measurements, panel layouts and material quantities for each site.
          </p>
        </div>
        {editor && (
          <div className="flex flex-wrap gap-2">
            <ImportProjectButton />
            <NewProjectButton />
          </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-senses-gray-100">
        <nav aria-label="Which projects" className="-mb-px flex">
          {[
            { mine: false, label: 'All projects' },
            { mine: true, label: 'Created by me' },
          ].map((t) => (
            <Link
              key={t.label}
              href={tabHref(t.mine)}
              aria-current={t.mine === mineOnly ? 'page' : undefined}
              className={`border-b-2 px-3 py-2 text-sm font-medium ${
                t.mine === mineOnly
                  ? 'border-senses-black text-senses-black'
                  : 'border-transparent text-senses-gray-500 hover:text-senses-black'
              }`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form role="search" className="mb-2 flex w-full gap-2 sm:w-auto" action="/">
          {mineOnly && <input type="hidden" name="show" value="mine" />}
          <label htmlFor="project-search" className="sr-only">
            Search projects
          </label>
          <input
            id="project-search"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Search by project or location"
            className="w-full border border-senses-gray-100 bg-white px-3 py-2 text-sm focus:border-senses-black focus:outline-none sm:w-72"
          />
          <button
            type="submit"
            className="border border-senses-gray-200 bg-white px-3 text-sm font-medium hover:border-senses-black"
          >
            Search
          </button>
        </form>
      </div>

      <div className="mt-5">
        {projects.length === 0 ? (
          query ? (
            <EmptyState
              title={`No projects match “${query}”`}
              action={
                <ButtonLink href={mineOnly ? '/?show=mine' : '/'} variant="secondary">
                  Clear search
                </ButtonLink>
              }
            >
              Check the spelling, or search by the site location instead.
            </EmptyState>
          ) : (
            <EmptyState
              title={mineOnly ? 'You haven’t created any projects yet' : 'No projects yet'}
              action={editor ? <NewProjectButton /> : undefined}
            >
              {editor
                ? 'Create a project, then add its walls. You can also import a RAMA desktop file or the Excel template.'
                : 'Projects your team creates will appear here.'}
            </EmptyState>
          )
        ) : (
          <>
            <p className="mb-2 text-sm text-senses-gray-500" aria-live="polite">
              {total > LIMIT
                ? `Showing the ${LIMIT} most recent of ${plural(total, 'project')}`
                : plural(total, 'project')}
            </p>
            <div className="overflow-x-auto border border-senses-gray-100 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-senses-gray-50 text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Project
                    </th>
                    <th scope="col" className="hidden px-4 py-3 md:table-cell">
                      Location
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Walls
                    </th>
                    <th scope="col" className="hidden px-4 py-3 sm:table-cell">
                      Last change
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-senses-gray-100">
                  {projects.map((p) => (
                    <tr key={p.id} className="hover:bg-senses-gray">
                      <td className="px-4 py-3">
                        <Link href={`/projects/${p.id}`} className="font-semibold hover:underline">
                          {p.name}
                        </Link>
                        <p className="text-xs text-senses-gray-500 md:hidden">{p.location || '—'}</p>
                        <p className="text-xs text-senses-gray-500">by {p.createdBy.name || p.createdBy.email}</p>
                      </td>
                      <td className="hidden px-4 py-3 text-senses-gray-700 md:table-cell">{p.location || '—'}</td>
                      <td className="tabular px-4 py-3 text-right">{p.wallCount}</td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        <time dateTime={p.updatedAt.toISOString()} title={formatDateTime(p.updatedAt)}>
                          {formatRelative(p.updatedAt)}
                        </time>
                        <span className="block text-xs text-senses-gray-500">
                          {p.updatedBy.name || p.updatedBy.email}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ProjectRowActions
                          id={p.id}
                          name={p.name}
                          canDuplicate={editor}
                          canDelete={editor && (p.createdById === member.id || member.role === 'SUPER_ADMIN')}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
