import type { Metadata } from 'next'
import { allowedEmailDomain, isEnvSuperAdmin } from '@/lib/config'
import { prisma } from '@/lib/db'
import { requireSuperAdmin } from '@/lib/session'
import { Badge } from '@/components/ui/notice'
import { formatDateTime, formatRelative } from '@/components/ui/format'
import { ROLE_HELP, ROLE_LABELS, TEAM_LABELS } from '@/components/shell/roles'
import AddPersonButton from '@/components/people/AddPersonButton'
import PersonActions from '@/components/people/PersonActions'

export const metadata: Metadata = { title: 'People' }

export default async function PeoplePage() {
  const me = await requireSuperAdmin()
  const members = await prisma.member.findMany({
    orderBy: [{ status: 'asc' }, { name: 'asc' }, { email: 'asc' }],
    include: { _count: { select: { projectsCreated: true, projectsUpdated: true } } },
  })
  const active = members.filter((m) => m.status === 'ACTIVE').length
  const domain = allowedEmailDomain()

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">People</h1>
          <p className="mt-1 text-sm text-senses-gray-600">
            Who can sign in to RAMA with their @{domain} Google account. {active} active of {members.length}.
          </p>
        </div>
        <AddPersonButton domain={domain} />
      </div>

      <dl className="mt-6 grid gap-px border border-senses-gray-100 bg-senses-gray-100 sm:grid-cols-3">
        {(Object.keys(ROLE_LABELS) as (keyof typeof ROLE_LABELS)[]).map((r) => (
          <div key={r} className="bg-white px-4 py-3">
            <dt className="font-semibold">{ROLE_LABELS[r]}</dt>
            <dd className="text-sm text-senses-gray-600">{ROLE_HELP[r]}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 overflow-x-auto border border-senses-gray-100 bg-white">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-senses-gray-50 text-left text-xs font-bold tracking-wider text-senses-gray-500 uppercase">
            <tr>
              <th scope="col" className="px-4 py-3">
                Person
              </th>
              <th scope="col" className="px-4 py-3">
                Team
              </th>
              <th scope="col" className="px-4 py-3">
                Access
              </th>
              <th scope="col" className="px-4 py-3">
                Last sign-in
              </th>
              <th scope="col" className="px-4 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-senses-gray-100">
            {members.map((m) => {
              const locked = isEnvSuperAdmin(m.email)
              const role = locked ? 'SUPER_ADMIN' : m.role
              const suspended = m.status === 'SUSPENDED'
              return (
                <tr key={m.id} className={suspended ? 'bg-senses-gray text-senses-gray-500' : ''}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-senses-black">
                      {m.name || m.email.split('@')[0]}
                      {m.id === me.id && <span className="ml-2 text-xs font-normal text-senses-gray-500">(you)</span>}
                    </p>
                    <p className="text-xs text-senses-gray-500">{m.email}</p>
                  </td>
                  <td className="px-4 py-3">{TEAM_LABELS[m.team]}</td>
                  <td className="px-4 py-3">
                    <span className="flex flex-wrap gap-1">
                      <Badge tone={role === 'SUPER_ADMIN' ? 'dark' : role === 'ESTIMATOR' ? 'yellow' : 'neutral'}>
                        {ROLE_LABELS[role]}
                      </Badge>
                      {suspended && <Badge tone="danger">Suspended</Badge>}
                      {locked && <Badge>Server setting</Badge>}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {m.lastSignInAt ? (
                      <time dateTime={m.lastSignInAt.toISOString()} title={formatDateTime(m.lastSignInAt)}>
                        {formatRelative(m.lastSignInAt)}
                      </time>
                    ) : (
                      <span className="text-senses-gray-500">Never</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <PersonActions
                      person={{ id: m.id, email: m.email, name: m.name, role, team: m.team, status: m.status }}
                      isSelf={m.id === me.id}
                      locked={locked}
                      canRemove={!m._count.projectsCreated && !m._count.projectsUpdated}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
