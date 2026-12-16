import 'server-only'

import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { nextCookies } from 'better-auth/next-js'
import { logActivity } from './activity'
import { allowedEmailDomain, isEnvSuperAdmin, normalizeEmail } from './config'
import { prisma } from './db'

/** Why a sign-in was refused. Shown on the login page (see app/login/messages.ts). */
export type SignInRefusal = 'wrong_domain' | 'not_invited' | 'suspended'

/**
 * The access rule, checked at every Google sign-in: a company account that a Super Admin has added
 * and not suspended. Emails in SUPERADMIN_EMAILS always get in, as Super Admin.
 */
export async function checkSignIn(rawEmail: string | null | undefined): Promise<SignInRefusal | null> {
  const email = normalizeEmail(rawEmail ?? '')
  if (!email.endsWith(`@${allowedEmailDomain()}`)) return 'wrong_domain'
  if (isEnvSuperAdmin(email)) {
    await prisma.member.upsert({
      where: { email },
      create: { email, role: 'SUPER_ADMIN', status: 'ACTIVE' },
      update: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
    })
    return null
  }
  const member = await prisma.member.findUnique({ where: { email }, select: { status: true } })
  if (!member) return 'not_invited'
  if (member.status !== 'ACTIVE') return 'suspended'
  return null
}

export const auth = betterAuth({
  appName: 'RAMA',
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      // Google only offers accounts of this Workspace, and Better Auth rejects any other `hd` claim.
      hd: allowedEmailDomain(),
      prompt: 'select_account',
    },
  },
  user: {
    // Runs on every Google sign-in with the fresh email from Google.
    async validateUserInfo({ user }) {
      const refusal = await checkSignIn(user.email)
      return refusal ? { error: refusal } : undefined
    },
  },
  databaseHooks: {
    session: {
      create: {
        // Second check, in case a session is ever created another way.
        async before(session) {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { email: true } })
          return (await checkSignIn(user?.email)) === null
        },
        // Bookkeeping only: a failure here must never stop someone signing in.
        async after(session) {
          try {
            const user = await prisma.user.findUnique({ where: { id: session.userId } })
            if (!user) return
            const member = await prisma.member.update({
              where: { email: normalizeEmail(user.email) },
              data: { lastSignInAt: new Date(), ...(user.name ? { name: user.name } : {}) },
            })
            await logActivity({
              action: 'auth.sign_in',
              summary: `${member.name || member.email} signed in`,
              actorId: member.id,
            })
          } catch (err) {
            console.error('Could not record sign-in', err)
          }
        },
      },
    },
  },
  session: {
    // Sessions live in the database and are checked on every request, so removing access is immediate.
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  advanced: {
    cookiePrefix: 'rama',
  },
  plugins: [nextCookies()],
})
