import type { Metadata } from 'next'
import Link from 'next/link'
import { prisma } from '@/lib/db'
import { requireSuperAdmin } from '@/lib/session'
import { EmptyState } from '@/components/ui/notice'
import { formatDateTime } from '@/components/ui/format'

export const metadata: Metadata = { title: 'Activity' }

const FILTERS = {
  all: { label: 'Everything', prefix: '' },
  project: { label: 'Projects', prefix: 'project.' },
  member: { label: 'Access changes', prefix: 'member.' },
  auth: { label: 'Sign-ins', prefix: 'auth.' },
} as const
type FilterKey = keyof typeof FILTERS

const LIMIT = 300

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireSuperAdmin()
  const { show } = await searchParams
  const filter: FilterKey = show && show in FILTERS ? (show as FilterKey) : 'all'
  const prefix = FILTERS[filter].prefix

  const items = await prisma.activity.findMany({
    where: prefix ? { action: { startsWith: prefix } } : undefined,
    orderBy: { createdAt: 'desc' },
    take: LIMIT,
    include: {
      actor: { select: { name: true, email: true } },
      project: { select: { id: true, deletedAt: true } },
    },
  })

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-8">
      <h1 className="text-3xl font-bold">Activity</h1>
      <p className="mt-1 text-sm text-senses-gray-600">
        Sign-ins, access changes, project saves and downloads. Most recent first.
      </p>

      <nav aria-label="Filter activity" className="mt-6 flex flex-wrap gap-1 border-b border-senses-gray-100">
        {(Object.keys(FILTERS) as FilterKey[]).map((k) => (
          <Link
            key={k}
            href={k === 'all' ? '/admin/activity' : `/admin/activity?show=${k}`}
            aria-current={k === filter ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
              k === filter
                ? 'border-senses-black text-senses-black'
                : 'border-transparent text-senses-gray-500 hover:text-senses-black'
            }`}
          >
            {FILTERS[k].label}
          </Link>
        ))}
      </nav>

      <div className="mt-5">
        {items.length === 0 ? (
          <EmptyState title="Nothing here yet" />
        ) : (
          <ol className="divide-y divide-senses-gray-100 border border-senses-gray-100 bg-white">
            {items.map((a) => (
              <li key={a.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-baseline sm:gap-4">
                <time
                  dateTime={a.createdAt.toISOString()}
                  className="tabular shrink-0 text-xs text-senses-gray-500 sm:w-44"
                >
                  {formatDateTime(a.createdAt)}
                </time>
                <span className="min-w-0 flex-1">
                  {a.project && !a.project.deletedAt ? (
                    <Link href={`/projects/${a.project.id}`} className="hover:underline">
                      {a.summary}
                    </Link>
                  ) : (
                    a.summary
                  )}
                </span>
                <span className="shrink-0 text-xs text-senses-gray-500">
                  {a.actor ? a.actor.name || a.actor.email : 'System'}
                </span>
              </li>
            ))}
          </ol>
        )}
        {items.length === LIMIT && (
          <p className="mt-2 text-xs text-senses-gray-500">Showing the latest {LIMIT} entries.</p>
        )}
      </div>
    </div>
  )
}
