import type { Metadata } from 'next'
import Image from 'next/image'
import { redirect } from 'next/navigation'
import { allowedEmailDomain, envSuperAdmins } from '@/lib/config'
import { prisma } from '@/lib/db'
import { devLoginEnabled } from '@/lib/dev-login'
import { getCurrentMember } from '@/lib/session'
import GoogleButton from './GoogleButton'
import { signInMessage } from './messages'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentMember()) redirect('/')
  const { error } = await searchParams
  const domain = allowedEmailDomain()
  const message = signInMessage(error, domain)
  // Local development only: everyone with access, plus the SUPERADMIN_EMAILS people (who may not have signed in yet).
  const devPeople = devLoginEnabled()
    ? await (async () => {
        const members = await prisma.member.findMany({
          where: { status: 'ACTIVE' },
          orderBy: { email: 'asc' },
          take: 20,
        })
        const listed = new Set(members.map((m) => m.email))
        const admins = [...envSuperAdmins()].filter((e) => !listed.has(e))
        return [...admins.map((email) => ({ id: email, email, role: 'SUPER_ADMIN' })), ...members]
      })()
    : []

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="border border-senses-gray-100 bg-white">
          <div className="h-1 bg-senses-yellow" />
          <div className="px-8 pt-8 pb-10">
            <Image src="/images/logo/logo-black.svg" alt="Senses Akustik" width={112} height={49} priority />
            <h1 className="mt-8 text-4xl font-bold tracking-wide">RAMA</h1>
            <p className="mt-1 text-sm text-senses-gray-600">Acoustic panel estimator</p>

            {message && (
              <p role="alert" className="mt-6 border-l-2 border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
                {message}
              </p>
            )}

            <div className="mt-8">
              <GoogleButton />
            </div>
            <p className="mt-4 text-sm text-senses-gray-600">
              Sign in with your <span className="font-semibold text-senses-black">@{domain}</span> Google account. Your
              RAMA Super Admin gives you access.
            </p>
          </div>
          {devPeople.length > 0 && (
            <div className="border-t border-dashed border-senses-gray-200 bg-warn-bg px-8 py-5">
              <p className="text-xs font-bold tracking-widest text-warn uppercase">Local development only</p>
              <ul className="mt-2 space-y-1">
                {devPeople.map((m) => (
                  <li key={m.id}>
                    <a
                      href={`/api/dev-login?email=${encodeURIComponent(m.email)}`}
                      className="text-sm underline hover:text-senses-black"
                    >
                      Sign in as {m.email} ({m.role.replace('_', ' ').toLowerCase()})
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-senses-gray-500">© Senses Akustik Pvt. Ltd.</p>
      </div>
    </main>
  )
}
