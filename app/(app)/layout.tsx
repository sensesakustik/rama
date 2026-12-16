import { requireMember } from '@/lib/session'
import AppNav from '@/components/shell/AppNav'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const member = await requireMember()
  return (
    <div className="min-h-screen lg:flex">
      <a
        href="#main"
        className="sr-only z-50 bg-senses-yellow px-4 py-2 font-medium text-senses-black focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <AppNav member={{ name: member.name, email: member.email, role: member.role, image: member.image }} />
      <main id="main" className="min-w-0 flex-1">
        {children}
      </main>
    </div>
  )
}
