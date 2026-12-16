'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { logActivity } from '@/lib/activity'
import { runAction, type ActionResult } from '@/lib/action-result'
import { allowedEmailDomain, isEnvSuperAdmin, normalizeEmail } from '@/lib/config'
import { prisma } from '@/lib/db'
import { memberOrThrow } from '@/lib/session'

const roleSchema = z.enum(['SUPER_ADMIN', 'ESTIMATOR', 'VIEWER'])
const teamSchema = z.enum(['DESIGN', 'SALES', 'PRODUCTION', 'OTHER'])
const ROLE_LABEL = { SUPER_ADMIN: 'Super Admin', ESTIMATOR: 'Estimator', VIEWER: 'Viewer' } as const

/** Signs a person out everywhere, so a change of access applies at once. */
async function endSessions(email: string) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (user) await prisma.session.deleteMany({ where: { userId: user.id } })
}

export async function addMember(input: {
  email: string
  name: string
  role: string
  team: string
}): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const admin = await memberOrThrow({ superAdmin: true })
    const email = normalizeEmail(input.email ?? '')
    const domain = allowedEmailDomain()
    if (!z.email().safeParse(email).success) return { ok: false, error: 'Enter a valid email address.' }
    if (!email.endsWith(`@${domain}`)) return { ok: false, error: `Only @${domain} accounts can use RAMA.` }
    const role = roleSchema.safeParse(input.role)
    const team = teamSchema.safeParse(input.team)
    if (!role.success || !team.success) return { ok: false, error: 'Choose an access level and a team.' }
    const existing = await prisma.member.findUnique({ where: { email } })
    if (existing)
      return {
        ok: false,
        error: `${email} already has access${existing.status === 'SUSPENDED' ? ' (suspended)' : ''}.`,
      }
    const name = (input.name ?? '').trim().slice(0, 120)
    const member = await prisma.member.create({
      data: { email, name, role: role.data, team: team.data, addedById: admin.id },
    })
    await logActivity({
      action: 'member.added',
      summary: `Gave ${name || email} access as ${ROLE_LABEL[role.data]}`,
      actorId: admin.id,
    })
    revalidatePath('/admin/people')
    return { ok: true, id: member.id }
  })
}

export async function updateMember(input: {
  id: string
  name: string
  role: string
  team: string
}): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await memberOrThrow({ superAdmin: true })
    const role = roleSchema.safeParse(input.role)
    const team = teamSchema.safeParse(input.team)
    if (!role.success || !team.success) return { ok: false, error: 'Choose an access level and a team.' }
    const member = await prisma.member.findUnique({ where: { id: input.id } })
    if (!member) return { ok: false, error: 'This person no longer has an access record.' }
    if (isEnvSuperAdmin(member.email) && role.data !== 'SUPER_ADMIN') {
      return { ok: false, error: 'This Super Admin is set in the server settings and can’t be changed here.' }
    }
    if (member.id === admin.id && role.data !== 'SUPER_ADMIN') {
      return { ok: false, error: 'You can’t remove your own Super Admin access. Ask another Super Admin.' }
    }
    await prisma.member.update({
      where: { id: member.id },
      data: { name: (input.name ?? '').trim().slice(0, 120), role: role.data, team: team.data },
    })
    if (member.role !== role.data) {
      await endSessions(member.email)
      await logActivity({
        action: 'member.role_changed',
        summary: `Changed ${member.name || member.email} from ${ROLE_LABEL[member.role]} to ${ROLE_LABEL[role.data]}`,
        actorId: admin.id,
      })
    }
    revalidatePath('/admin/people')
    return { ok: true }
  })
}

export async function setMemberStatus(input: { id: string; status: 'ACTIVE' | 'SUSPENDED' }): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await memberOrThrow({ superAdmin: true })
    const member = await prisma.member.findUnique({ where: { id: input.id } })
    if (!member) return { ok: false, error: 'This person no longer has an access record.' }
    if (input.status === 'SUSPENDED') {
      if (member.id === admin.id) return { ok: false, error: 'You can’t suspend yourself.' }
      if (isEnvSuperAdmin(member.email))
        return { ok: false, error: 'This Super Admin is set in the server settings and can’t be suspended here.' }
    }
    await prisma.member.update({
      where: { id: member.id },
      data: { status: input.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE' },
    })
    if (input.status === 'SUSPENDED') await endSessions(member.email)
    await logActivity({
      action: input.status === 'SUSPENDED' ? 'member.suspended' : 'member.reactivated',
      summary: `${input.status === 'SUSPENDED' ? 'Suspended' : 'Restored'} access for ${member.name || member.email}`,
      actorId: admin.id,
    })
    revalidatePath('/admin/people')
    return { ok: true }
  })
}

/** Removes someone who never used RAMA (e.g. a typo). Anyone with projects is suspended instead. */
export async function removeMember(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await memberOrThrow({ superAdmin: true })
    const member = await prisma.member.findUnique({
      where: { id },
      include: { _count: { select: { projectsCreated: true, projectsUpdated: true } } },
    })
    if (!member) return { ok: true }
    if (member.id === admin.id || isEnvSuperAdmin(member.email))
      return { ok: false, error: 'This person can’t be removed.' }
    if (member._count.projectsCreated || member._count.projectsUpdated) {
      return { ok: false, error: 'This person has worked on projects, so their record is kept. Suspend them instead.' }
    }
    await endSessions(member.email)
    await prisma.member.delete({ where: { id } })
    await logActivity({
      action: 'member.removed',
      summary: `Removed ${member.name || member.email}`,
      actorId: admin.id,
    })
    revalidatePath('/admin/people')
    return { ok: true }
  })
}
