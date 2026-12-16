'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { ROLE_LABELS, type RoleKey } from './roles'

interface NavMember {
  name: string
  email: string
  role: RoleKey
  image: string | null
}

const ITEMS = [
  { href: '/', label: 'Projects', admin: false },
  { href: '/admin/people', label: 'People', admin: true },
  { href: '/admin/activity', label: 'Activity', admin: true },
]

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/' || pathname.startsWith('/projects')
  return pathname.startsWith(href)
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

export default function AppNav({ member }: { member: NavMember }) {
  const pathname = usePathname()
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const items = ITEMS.filter((i) => !i.admin || member.role === 'SUPER_ADMIN')

  async function signOut() {
    setSigningOut(true)
    await authClient.signOut()
    router.replace('/login')
    router.refresh()
  }

  const links = (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const active = isActive(pathname, item.href)
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
              className={`block px-3 py-2 text-sm font-medium transition-colors ${
                active ? 'bg-senses-yellow text-senses-black' : 'text-white/65 hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.label}
            </Link>
          </li>
        )
      })}
    </ul>
  )

  const userCard = (
    <div className="border-t border-white/10 pt-4">
      <div className="flex items-center gap-3">
        {member.image ? (
          <Image src={member.image} alt="" width={32} height={32} className="size-8" unoptimized />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center bg-senses-teal text-xs font-bold text-senses-black"
          >
            {initials(member.name)}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-white">{member.name}</p>
          <p className="truncate text-xs text-white/50">{ROLE_LABELS[member.role]}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={signOut}
        disabled={signingOut}
        className="mt-3 w-full border border-white/20 px-3 py-1.5 text-sm text-white/80 hover:border-white hover:text-white disabled:opacity-60"
      >
        {signingOut ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
  )

  return (
    <>
      {/* Phones and tablets: a top bar with a menu button. */}
      <header className="sticky top-0 z-30 bg-senses-black lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-3">
            <Image src="/images/logo/logo-white.svg" alt="Senses Akustik" width={72} height={32} />
            <span className="border-l border-white/20 pl-3 text-lg font-bold tracking-wide text-white">RAMA</span>
          </Link>
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((o) => !o)}
            className="px-2 py-1 text-sm font-medium text-white"
          >
            {menuOpen ? 'Close' : 'Menu'}
          </button>
        </div>
        {menuOpen && (
          <nav id="mobile-menu" aria-label="Main" className="space-y-4 px-4 pb-4">
            {links}
            {userCard}
          </nav>
        )}
      </header>

      {/* Desktop: a fixed black sidebar, like the Senses studio. */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-senses-black px-4 py-6 lg:flex">
        <Link href="/" className="mb-8 block px-3">
          <Image src="/images/logo/logo-white.svg" alt="Senses Akustik" width={96} height={42} />
          <span className="mt-3 block text-2xl font-bold tracking-wide text-white">RAMA</span>
          <span className="block text-xs text-white/50">Acoustic panel estimator</span>
        </Link>
        <nav aria-label="Main" className="flex-1">
          {links}
        </nav>
        {userCard}
      </aside>
    </>
  )
}
