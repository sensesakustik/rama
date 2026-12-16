import 'server-only'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import type { Role } from '@/app/generated/prisma/enums'
import { auth } from './auth'
import { isEnvSuperAdmin, normalizeEmail } from './config'
import { prisma } from './db'

export interface CurrentMember {
  id: string
  email: string
  name: string
  role: Role
  team: string
  image: string | null
  /** Set in SUPERADMIN_EMAILS on the server; can't be changed in the app. */
  locked: boolean
}

/**
 * The signed-in person, or null. Checks the login session and the person's access on every
 * request, so a suspended person is shut out at once. Cached for the length of one request.
 */
export const getCurrentMember = cache(async (): Promise<CurrentMember | null> => {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return null
  const email = normalizeEmail(session.user.email)
  const member = await prisma.member.findUnique({ where: { email } })
  if (!member || member.status !== 'ACTIVE') return null
  const locked = isEnvSuperAdmin(email)
  return {
    id: member.id,
    email: member.email,
    name: member.name || session.user.name || member.email,
    role: locked ? 'SUPER_ADMIN' : member.role,
    team: member.team,
    image: session.user.image ?? null,
    locked,
  }
})

/** For pages: the signed-in person, or a redirect to the login page. */
export async function requireMember(): Promise<CurrentMember> {
  const member = await getCurrentMember()
  if (!member) redirect('/login')
  return member
}

export async function requireSuperAdmin(): Promise<CurrentMember> {
  const member = await requireMember()
  if (member.role !== 'SUPER_ADMIN') redirect('/')
  return member
}

export function canEdit(member: Pick<CurrentMember, 'role'>): boolean {
  return member.role === 'SUPER_ADMIN' || member.role === 'ESTIMATOR'
}

/** For server actions and route handlers: throws instead of redirecting. */
export class AccessError extends Error {}

export async function memberOrThrow(options: { edit?: boolean; superAdmin?: boolean } = {}): Promise<CurrentMember> {
  const member = await getCurrentMember()
  if (!member) throw new AccessError('Your session has ended. Sign in again.')
  if (options.superAdmin && member.role !== 'SUPER_ADMIN') throw new AccessError('Only a Super Admin can do this.')
  if (options.edit && !canEdit(member)) throw new AccessError('You have view-only access to RAMA.')
  return member
}
